from enum import Enum
from typing import List, Optional
from pydantic import BaseModel, Field


class TrendDirection(str, Enum):
    INCREASING = "increasing"
    DECREASING = "decreasing"
    STABLE = "stable"


class MonthlyRent(BaseModel):
    month: str
    avg_price: float = Field(gt=0)


class PricePredictionResponse(BaseModel):
    price_history: List[MonthlyRent] = Field(default_factory=list)
    reference_area: Optional[float] = None
    data_source: str = "unknown"
    observed_month: Optional[str] = None
    comparison_month: str = Field(description="Tháng hiện tại theo giờ Việt Nam")
    comparison_price: float = Field(gt=0, description="Giá tháng hiện tại, ước tính nếu chưa có dữ liệu tháng này")
    forecast_horizon_months: int = Field(ge=1, description="Số tháng tính từ tháng có dữ liệu cuối cùng tới kỳ dự báo")
    forecast_month: Optional[str] = None
    district: str = Field(..., examples=["Quận 7"], description="Quận/Huyện dự đoán")
    room_type: Optional[str] = Field(default=None, examples=["phòng trọ"], description="Loại phòng (nếu có)")
    current_avg_price: float = Field(..., examples=[3200000.0], description="Giá trung bình của tháng có dữ liệu gần nhất (VND)")
    predicted_next_month: float = Field(..., examples=[3350000.0], description="Giá dự đoán tháng tiếp theo (VND)")
    trend: TrendDirection = Field(..., examples=[TrendDirection.INCREASING], description="Xu hướng: increasing, decreasing, stable")
    confidence_interval: List[float] = Field(
        ...,
        examples=[[3100000.0, 3600000.0]],
        description="Khoảng giá tham khảo, để trống nếu chưa đủ dữ liệu hiệu chỉnh cho kỳ dự báo này"
    )
    change_percentage: Optional[float] = Field(default=None, examples=[4.69], description="Tỷ lệ biến động giá dự kiến (%)")
    factors: List[str] = Field(
        default=[],
        examples=[["Dựa trên giá phòng trọ tại Quận 7 trong 6 tháng gần nhất của bộ dữ liệu."]],
        description="Cơ sở tính dự báo và giới hạn của dữ liệu"
    )


class DistrictPriceOverview(BaseModel):
    district: str = Field(..., examples=["Quận 7"])
    forecast_month: str
    predicted_next_month: float = Field(gt=0, description="Giá phòng trọ dự báo cho tháng tiếp theo")
    avg_price: float = Field(..., examples=[4350000.0])
    min_price: float = Field(..., examples=[2200000.0])
    max_price: float = Field(..., examples=[8500000.0])
    avg_price_per_m2: float = Field(..., examples=[195000.0])
    trend: TrendDirection = Field(..., examples=[TrendDirection.INCREASING])
    sample_count: int = Field(..., examples=[120])


class MarketTrendSummaryResponse(BaseModel):
    data_source: str = "unknown"
    updated_at: str
    overall_market_trend: TrendDirection
    districts: List[DistrictPriceOverview]
