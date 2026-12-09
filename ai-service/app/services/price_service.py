import logging
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Dict, List, Optional
import joblib
import numpy as np
from fastapi import HTTPException

from app.core.config import settings
from app.models.price_model import PriceFeatureEncoder
from app.schemas.price import (
    DistrictPriceOverview,
    MarketTrendSummaryResponse,
    PricePredictionResponse,
    TrendDirection,
)
from app.services.nlp_service import DISTRICT_ALIASES, remove_accents

logger = logging.getLogger("ai_service.price")


class PricePredictionService:
    def __init__(self):
        self.models_dir = settings.MODELS_DIR
        self.regressor = None
        self.rmse: float = 85000.0
        self.interval_radius: Optional[float] = None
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
        norm = remove_accents(raw.lower())
        if norm in DISTRICT_ALIASES:
            return DISTRICT_ALIASES[norm]
        for alias, std_name in DISTRICT_ALIASES.items():
            if alias == norm:
                return std_name
        return raw

    def predict_price_trend(
        self,
        district: str,
        room_type: Optional[str] = None
    ) -> PricePredictionResponse:
        """
        Dự đoán giá thuê trung bình tháng tiếp theo và xác định xu hướng thị trường
        """
        std_district = self._normalize_district(district)
        std_room_type = room_type.strip().lower() if room_type else "phòng trọ"
        if std_room_type not in ["phòng trọ", "chung cư mini", "studio"]:
            raise HTTPException(422, detail="Loại phòng chưa được hỗ trợ dự báo.")
        if self.regressor is None or self.encoder is None:
            raise HTTPException(503, detail="Mô hình dự báo giá chưa sẵn sàng.")
        if std_district not in self.district_stats:
            raise HTTPException(404, detail="Chưa có dữ liệu dự báo cho khu vực này.")

        observations = sorted((r for r in self.recent_observations
                               if r["district"] == std_district and r["room_type"] == std_room_type),
                              key=lambda r: str(r["date"]))
        if len(observations) < 2:
            raise HTTPException(503, detail="Chưa đủ lịch sử giá để dự báo cho loại phòng này.")
        previous, latest = observations[-2:]
        previous_date = datetime.fromisoformat(str(previous["date"]))
        observed_date = datetime.fromisoformat(str(latest["date"]))
        month_index = lambda date: date.year * 12 + date.month
        current_avg_price = float(latest["avg_price"])
        previous_price = float(previous["avg_price"])
        if (month_index(observed_date) - month_index(previous_date) != 1
                or not np.isfinite([current_avg_price, previous_price]).all()
                or min(current_avg_price, previous_price) <= 0):
            raise HTTPException(503, detail="Lịch sử giá chưa đủ điều kiện để dự báo.")
        # Forecast exactly one month beyond the latest observed data, matching training.
        # A historical dataset must never be presented as today's market observations.
        forecast_date = datetime(observed_date.year + (observed_date.month == 12),
                                 observed_date.month % 12 + 1, 1)
        next_month = forecast_date.month

        is_student_season = 1 if next_month in [8, 9, 10] else 0
        is_tet_season = 1 if next_month in [1, 2] else 0

        features = self.encoder.transform_single(
            district=std_district, room_type=std_room_type, month=next_month,
            is_student_season=is_student_season, is_tet_season=is_tet_season,
            lag_1_price=current_avg_price, lag_change_rate=current_avg_price / previous_price - 1,
        )
        raw_pred = float(self.regressor.predict([features])[0])
        if not np.isfinite(raw_pred) or raw_pred <= 0:
            raise HTTPException(503, detail="Mô hình chưa đưa ra được dự báo phù hợp.")
        predicted_next_month = round(raw_pred / 50000) * 50000

        # Tính tỷ lệ biến động (%)
        change_pct = round(((predicted_next_month - current_avg_price) / current_avg_price) * 100, 2)

        # Xác định xu hướng
        if change_pct >= 1.5:
            trend = TrendDirection.INCREASING
        elif change_pct <= -1.5:
            trend = TrendDirection.DECREASING
        else:
            trend = TrendDirection.STABLE

        # Prefer a held-out calibration residual radius. Legacy RMSE intervals
        # remain approximate reference ranges, without a coverage guarantee.
        margin = self.interval_radius if self.interval_radius is not None else 1.96 * self.rmse
        ci_lower = round(max(0.0, predicted_next_month - margin) / 50000) * 50000
        ci_upper = round((predicted_next_month + margin) / 50000) * 50000

        # Sinh các yếu tố tác động
        factors = ["Mô hình sử dụng giá hai tháng gần nhất trong bộ dữ liệu, khu vực, loại phòng và tháng dự báo."]
        if self.data_source == "synthetic":
            factors.append("Dữ liệu mô phỏng phục vụ thử nghiệm; không phản ánh giá thị trường thực tế hiện tại.")
        else:
            factors.append("Kết quả tham khảo theo bộ dữ liệu của mô hình, không phải báo giá thuê phòng.")

        return PricePredictionResponse(
            reference_area=latest.get("avg_area"),
            data_source=self.data_source,
            observed_month=observed_date.strftime("%Y-%m"),
            forecast_month=forecast_date.strftime("%Y-%m"),
            district=std_district,
            room_type=std_room_type,
            current_avg_price=float(current_avg_price),
            predicted_next_month=float(predicted_next_month),
            trend=trend,
            confidence_interval=[float(ci_lower), float(ci_upper)],
            change_percentage=change_pct,
            factors=factors
        )

    def get_market_overview(self) -> MarketTrendSummaryResponse:
        """Tổng quan xu hướng thị trường toàn TP.HCM theo từng quận"""
        if not self.district_stats:
            raise HTTPException(503, detail="Chưa có dữ liệu tổng quan giá thuê.")
        overviews: List[DistrictPriceOverview] = []

        for district, stat in self.district_stats.items():
            pred = self.predict_price_trend(district=district, room_type="phòng trọ")
            overviews.append(DistrictPriceOverview(
                district=district,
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
