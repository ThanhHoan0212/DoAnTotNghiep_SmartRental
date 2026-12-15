from datetime import date
from unittest.mock import Mock

import pytest
from fastapi import HTTPException

from app.services.price_service import PricePredictionService


@pytest.fixture
def service():
    instance = PricePredictionService.__new__(PricePredictionService)
    instance.regressor = Mock()
    instance.regressor.predict.return_value = [3300000]
    instance.encoder = Mock()
    instance.encoder.transform_single.return_value = [1]
    instance.district_stats = {"Quận 7": {"avg_price": 9900000}}
    instance.interval_radius = 200000
    instance.rmse = 100000
    instance.data_source = "synthetic"
    instance.recent_observations = [
        {"district": "Quận 7", "room_type": "phòng trọ", "date": "2025-11-01", "avg_price": 3000000},
        {"district": "Quận 7", "room_type": "phòng trọ", "date": "2025-12-01", "avg_price": 3150000},
        {"district": "Quận 7", "room_type": "studio", "date": "2025-12-01", "avg_price": 9000000},
    ]
    return instance


def test_serving_uses_observed_segment_lags_and_explicit_forecast_period(service):
    result = service.predict_price_trend("q7", "phòng trọ", as_of=date(2025, 12, 31))
    features = service.encoder.transform_single.call_args.kwargs
    assert features["lag_1_price"] == 3150000
    assert features["lag_change_rate"] == pytest.approx(.05)
    assert features["month"] == 1
    assert result.observed_month == "2025-12"
    assert result.forecast_month == "2026-01"
    assert result.current_avg_price == 3150000
    assert result.comparison_price == result.current_avg_price
    assert result.comparison_month == result.observed_month
    assert result.forecast_horizon_months == 1
    assert result.data_source == "synthetic"
    assert any("mô phỏng" in factor for factor in result.factors)


def test_legacy_model_advances_each_missing_month_without_altering_observations(service):
    service.regressor.predict.side_effect = [[3200000], [3250000], [3400000]]
    result = service.predict_price_trend("q7", as_of=date(2026, 2, 28))
    assert [call.kwargs["month"] for call in service.encoder.transform_single.call_args_list] == [1, 2, 3]
    assert result.comparison_price == 3250000
    assert result.predicted_next_month == 3400000
    assert result.forecast_month == "2026-03"
    assert result.observed_month == "2025-12"
    assert result.confidence_interval == []
    assert len(service.recent_observations) == 3


@pytest.mark.parametrize("missing", ["regressor", "encoder"])
def test_missing_model_returns_unavailable_instead_of_seasonal_guess(service, missing):
    setattr(service, missing, None)
    with pytest.raises(HTTPException) as error:
        service.predict_price_trend("Quận 7")
    assert error.value.status_code == 503


def test_unknown_district_does_not_receive_invented_default_price(service):
    with pytest.raises(HTTPException) as error:
        service.predict_price_trend("Khu vực chưa có dữ liệu")
    assert error.value.status_code == 404


def test_insufficient_history_for_room_type_does_not_borrow_other_segment_prices(service):
    with pytest.raises(HTTPException) as error:
        service.predict_price_trend("Quận 7", "studio")
    assert error.value.status_code == 503


def test_nonconsecutive_history_is_not_used_as_monthly_growth(service):
    service.recent_observations[0]["date"] = "2025-10-01"
    with pytest.raises(HTTPException) as error:
        service.predict_price_trend("Quận 7")
    assert error.value.status_code == 503


def test_invalid_model_price_is_not_presented_as_forecast(service):
    service.regressor.predict.return_value = [float("nan")]
    with pytest.raises(HTTPException) as error:
        service.predict_price_trend("Quận 7")
    assert error.value.status_code == 503
