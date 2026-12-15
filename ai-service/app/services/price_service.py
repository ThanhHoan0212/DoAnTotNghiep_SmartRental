import logging
from datetime import date, datetime, timezone
import re
from typing import Any, Dict, List, Optional
from zoneinfo import ZoneInfo
import joblib
import numpy as np
from fastapi import HTTPException

from app.core.config import settings
from app.models.price_model import (
    HISTORY_MONTHS, PriceFeatureEncoder, SeasonalPriceModel, price_bounds, round_rent,
)
from app.schemas.price import (
    DistrictPriceOverview,
    MarketTrendSummaryResponse,
    PricePredictionResponse,
    TrendDirection,
)
from app.services.nlp_service import DISTRICT_ALIASES, remove_accents

logger = logging.getLogger("ai_service.price")
VIETNAM = ZoneInfo("Asia/Ho_Chi_Minh")


class PricePredictionService:
    def __init__(self):
        self.models_dir = settings.MODELS_DIR
        self.regressor = None
        self.rmse: float = 85000.0
        self.interval_radius: Optional[float] = None
        self.relative_radius: Optional[float] = None
        self.radius_by_horizon: Dict[int, float] = {}
        self.encoder: Optional[PriceFeatureEncoder] = None
        self.district_stats: Dict[str, Dict[str, Any]] = {}
        self.data_source = "unknown"
        self.recent_observations: List[Dict[str, Any]] = []
        self.load_models()

    def load_models(self):
        """Tải mô hình dự đoán giá và thống kê thị trường vào bộ nhớ"""
        try:
            model_path = self.models_dir / "price_prediction_model.joblib"
            stats_path = self.models_dir / "price_district_market_stats.joblib"
            encoder_path = self.models_dir / "price_feature_encoder.joblib"

            if model_path.exists():
                artifact = joblib.load(model_path)
                self.regressor = artifact["regressor"]
                self.rmse = artifact.get("rmse", 85000.0)
                self.interval_radius = artifact.get("interval_radius")
                self.relative_radius = artifact.get("relative_radius")
                self.radius_by_horizon = artifact.get("radius_by_horizon", {})
                self.data_source = artifact.get("data_source", "unknown")
                self.recent_observations = artifact.get("recent_observations", [])

            if stats_path.exists():
                self.district_stats = joblib.load(stats_path)

            if encoder_path.exists():
                self.encoder = joblib.load(encoder_path)

            logger.info("Price prediction models loaded successfully. RMSE: %.0f VND", self.rmse)
        except Exception as e:
            logger.error("Error loading price prediction models: %s", str(e), exc_info=True)

    def _normalize_district(self, district: str) -> str:
        """Chuẩn hóa tên quận (hỗ trợ cả alias như q7, binh thanh, thu duc)"""
        raw = district.strip()
        norm = " ".join(remove_accents(raw.lower()).split())
        numbered = re.fullmatch(r"(?:q\.?|quan)\s*0?([1-9]|1[0-2])", norm)
        if numbered:
            return f"Quận {numbered[1]}"
        return DISTRICT_ALIASES.get(norm, raw)

    def predict_price_trend(
        self,
        district: str,
        room_type: Optional[str] = None,
        *,
        as_of: Optional[date] = None,
    ) -> PricePredictionResponse:
        """
        Dự đoán giá thuê trung bình tháng tiếp theo và xác định xu hướng thị trường
        """
        std_district = self._normalize_district(district)
        room_types = {"phong tro": "phòng trọ", "chung cu mini": "chung cư mini", "studio": "studio"}
        std_room_type = room_types.get(" ".join(remove_accents((room_type or "phòng trọ").lower()).split()))
        if not std_room_type:
            raise HTTPException(422, detail="Loại phòng chưa được hỗ trợ dự báo.")
        if self.regressor is None or self.encoder is None:
            raise HTTPException(503, detail="Mô hình dự báo giá chưa sẵn sàng.")
        if std_district not in self.district_stats:
            raise HTTPException(404, detail="Chưa có dữ liệu dự báo cho khu vực này.")

        today = as_of or datetime.now(VIETNAM).date()
        forecast_date = date(today.year + (today.month == 12), today.month % 12 + 1, 1)
        observations = sorted((r for r in self.recent_observations
                               if r["district"] == std_district and r["room_type"] == std_room_type
                               and str(r["date"])[:7] <= today.strftime("%Y-%m")),
                              key=lambda r: str(r["date"]))
        if len(observations) < 2:
            raise HTTPException(503, detail="Chưa đủ lịch sử giá để dự báo cho loại phòng này.")
        seasonal = isinstance(self.regressor, SeasonalPriceModel)
        observations = observations[-HISTORY_MONTHS:] if seasonal else observations[-2:]
        try:
            dates = [datetime.fromisoformat(str(r["date"])) for r in observations]
            prices = [float(r["avg_price"]) for r in observations]
        except (TypeError, KeyError, ValueError) as exc:
            raise HTTPException(503, detail="Dữ liệu lịch sử giá chưa hợp lệ.") from exc
        indices = [date.year * 12 + date.month for date in dates]
        if (not np.all(np.diff(indices) == 1) or not np.isfinite(prices).all() or min(prices) <= 0):
            raise HTTPException(503, detail="Lịch sử giá chưa đủ điều kiện để dự báo.")
        observed_date, latest = dates[-1], observations[-1]
        horizon = forecast_date.year * 12 + forecast_date.month - indices[-1]
        first_month = observed_date.month % 12 + 1
        if seasonal:
            try:
                path = self.regressor.forecast([first_month], [prices[::-1]], horizon)[0]
            except ValueError as exc:
                raise HTTPException(503, detail="Chưa tính được giá cho tháng tiếp theo.") from exc
        else:
            path = self._legacy_forecast(std_district, std_room_type, prices, first_month, horizon)

        # Compare adjacent calendar months. Never append forecasts to the observed history.
        comparison_price = float(path[-2]) if horizon > 1 else prices[-1]
        predicted_next_month = float(path[-1])
        change_pct = round((predicted_next_month / comparison_price - 1) * 100, 2)

        # Xác định xu hướng
        if change_pct >= 1.5:
            trend = TrendDirection.INCREASING
        elif change_pct <= -1.5:
            trend = TrendDirection.DECREASING
        else:
            trend = TrendDirection.STABLE

        # A one-step residual is not a calibrated error for a three-month projection.
        interval = []
        margin = None
        if seasonal:
            radius = self.relative_radius if horizon == 1 else self.radius_by_horizon.get(horizon)
            if radius is not None and np.isfinite(radius) and radius >= 0:
                margin = predicted_next_month * radius
        elif horizon == 1:
            margin = self.interval_radius if self.interval_radius is not None else 1.96 * self.rmse
        if margin is not None:
            interval = list(price_bounds(predicted_next_month, margin))

        # Sinh các yếu tố tác động
        factors = [f"Dựa trên giá {std_room_type} tại {std_district} trong {len(prices)} tháng gần nhất của bộ dữ liệu."]
        if horizon > 1:
            factors.append(f"Dữ liệu đến tháng {observed_date:%m/%Y}. Giá tháng {today:%m/%Y} là ước tính để so sánh với tháng {forecast_date:%m/%Y}.")
        if seasonal:
            factors.append("Mô hình ưu tiên các tháng gần đây và điều chỉnh theo mức biến động từng tháng trong năm.")
        if not interval:
            factors.append(f"Chưa đủ dữ liệu để tính khoảng giá cho dự báo trước {horizon} tháng.")
        if self.data_source == "synthetic":
            factors.append("Dữ liệu mô phỏng chỉ dùng để minh họa.")
        else:
            factors.append("Kết quả tham khảo theo bộ dữ liệu của mô hình, không phải báo giá thuê phòng.")

        return PricePredictionResponse(
            reference_area=latest.get("avg_area"),
            data_source=self.data_source,
            observed_month=observed_date.strftime("%Y-%m"),
            comparison_month=today.strftime("%Y-%m"),
            comparison_price=comparison_price,
            forecast_horizon_months=horizon,
            forecast_month=forecast_date.strftime("%Y-%m"),
            price_history=[{"month": date.strftime("%Y-%m"), "avg_price": price}
                           for date, price in zip(dates, prices)],
            district=std_district,
            room_type=std_room_type,
            current_avg_price=prices[-1],
            predicted_next_month=float(predicted_next_month),
            trend=trend,
            confidence_interval=interval,
            change_percentage=change_pct,
            factors=factors
        )

    def _legacy_forecast(self, district, room_type, prices, first_month, horizon):
        """Older Gradient Boosting artifacts only accept two prices per step."""
        previous, last = prices[-2:]
        path = []
        for step in range(horizon):
            month = (first_month - 1 + step) % 12 + 1
            features = self.encoder.transform_single(
                district=district, room_type=room_type, month=month,
                is_student_season=int(month in [8, 9, 10]), is_tet_season=int(month in [1, 2]),
                lag_1_price=last, lag_change_rate=last / previous - 1,
            )
            previous, last = last, float(self.regressor.predict([features])[0])
            if not np.isfinite(last) or last <= 0:
                raise HTTPException(503, detail="Mô hình chưa đưa ra được dự báo phù hợp.")
            path.append(last)
        return round_rent(path)

    def get_market_overview(self) -> MarketTrendSummaryResponse:
        """Tổng quan xu hướng thị trường toàn TP.HCM theo từng quận"""
        if not self.district_stats:
            raise HTTPException(503, detail="Chưa có dữ liệu tổng quan giá thuê.")
        overviews: List[DistrictPriceOverview] = []

        today = datetime.now(VIETNAM).date()
        for district, stat in self.district_stats.items():
            pred = self.predict_price_trend(district=district, room_type="phòng trọ", as_of=today)
            overviews.append(DistrictPriceOverview(
                district=district,
                forecast_month=pred.forecast_month,
                predicted_next_month=pred.predicted_next_month,
                avg_price=float(stat["avg_price"]),
                min_price=float(stat["min_price"]),
                max_price=float(stat["max_price"]),
                avg_price_per_m2=float(stat["avg_price_per_m2"]),
                trend=pred.trend,
                sample_count=int(stat.get("sample_count", 0))
            ))

        # Xu hướng toàn thị trường
        inc_count = sum(1 for o in overviews if o.trend == TrendDirection.INCREASING)
        dec_count = sum(1 for o in overviews if o.trend == TrendDirection.DECREASING)
        if inc_count > len(overviews) // 2:
            overall_trend = TrendDirection.INCREASING
        elif dec_count > len(overviews) // 2:
            overall_trend = TrendDirection.DECREASING
        else:
            overall_trend = TrendDirection.STABLE

        return MarketTrendSummaryResponse(
            data_source=self.data_source,
            updated_at=datetime.now(timezone.utc).isoformat(),
            overall_market_trend=overall_trend,
            districts=overviews
        )


price_service = PricePredictionService()
