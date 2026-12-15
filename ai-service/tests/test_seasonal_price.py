from datetime import date, datetime, timezone

import numpy as np
import pandas as pd
import pytest

from app.ml.evaluation import load_csv
from app.ml.train_price_prediction import (
    DATA_PATH, LAG_COLUMNS, attach_price_lags, chronological_splits, prepare_feature_frame,
    seasonal_prediction, projections_at_horizon,
)
from app.models.price_model import SeasonalPriceModel, price_bounds
from app.services.price_service import PricePredictionService


def test_price_history_stops_at_gaps_and_does_not_cross_room_types():
    months = pd.to_datetime(["2025-01", "2025-02", "2025-03", "2025-05", "2025-06", "2025-07"])
    data = pd.DataFrame({"district": "Quận 7", "room_type": "studio", "date": months,
                         "avg_price": [10, 11, 12, 13, 14, 15]})
    mixed = pd.concat([data, data.assign(room_type="phòng trọ", avg_price=30)], ignore_index=True)
    frame = attach_price_lags(mixed.sample(frac=1, random_state=42))
    studio = frame[frame.room_type == "studio"]
    assert studio.lag_1_price.tolist() == [11, 14]
    assert studio.lag_2_price.tolist() == [10, 13]
    assert studio.lag_3_price.isna().all()


def test_next_price_does_not_depend_on_target_or_future_prices():
    raw = load_csv(DATA_PATH)
    frame = chronological_splits(prepare_feature_frame(raw))
    first_test = frame[frame.split == "test"].date.min()
    raw.loc[pd.to_datetime(raw.date) >= first_test, "avg_price"] *= 10
    changed = chronological_splits(prepare_feature_frame(raw))
    def forecast(data):
        model = SeasonalPriceModel().fit(data[data.split == "train"])
        return seasonal_prediction(model, data[data.date == first_test])
    np.testing.assert_array_equal(forecast(frame), forecast(changed))


def test_api_uses_the_same_history_and_rounding_as_evaluation():
    raw = load_csv(DATA_PATH)
    frame = chronological_splits(prepare_feature_frame(raw))
    model = SeasonalPriceModel().fit(frame[frame.split == "train"])
    row = frame[(frame.district == "Quận 7") & (frame.room_type == "studio")].tail(1)
    service = PricePredictionService()
    service.regressor = model
    service.relative_radius = .021
    service.recent_observations = raw[pd.to_datetime(raw.date) < row.date.iloc[0]].to_dict("records")
    cutoff = (row.date.iloc[0] - pd.DateOffset(months=1)).date()
    result = service.predict_price_trend("Q. 07", "STUDIO", as_of=cutoff)
    assert result.predicted_next_month == seasonal_prediction(model, row)[0]
    assert [v.avg_price for v in reversed(result.price_history)] == row[LAG_COLUMNS].iloc[0].tolist()
    assert result.forecast_month == row.date.iloc[0].strftime("%Y-%m")
    assert result.confidence_interval == list(price_bounds(
        result.predicted_next_month, result.predicted_next_month * .021))


def test_seasonal_adjustment_wraps_in_january_and_unseen_month_uses_last_price():
    model = SeasonalPriceModel().fit(pd.DataFrame({
        "month": [1, 1, 12, 12], "avg_price": [110, 110, 100, 100], "lag_1_price": [100] * 4,
    }))
    assert model.predict([1], [[100, 100]])[0] == pytest.approx(110)
    assert model.predict([2], [[150, 100]])[0] == 150
    assert model.predict([1], [[100, 100, np.nan]])[0] == pytest.approx(110)


@pytest.mark.parametrize("prices", [[0, 1], [1, np.inf], [1, np.nan], [1, 2, np.nan, 3]])
def test_bad_prices_do_not_produce_a_forecast(prices):
    with pytest.raises(ValueError, match="consecutive"):
        SeasonalPriceModel().predict([1], [prices])


def test_reference_interval_rounds_outwards_and_scales_with_rent():
    assert price_bounds(3_000_000, 63_000) == (2_900_000, 3_100_000)
    assert price_bounds(6_000_000, 126_000) == (5_850_000, 6_150_000)
    assert price_bounds(1_000_000, 1_200_000)[0] == 0


def test_december_request_projects_january_and_keeps_estimates_out_of_history():
    service = PricePredictionService()
    service.regressor.log_changes[:] = 0.0
    service.regressor.log_changes[[10, 11, 0]] = np.log([1.10, 1.05, 0.90])
    service.radius_by_horizon = {3: .05}
    service.recent_observations = [
        {"district": "Quận 7", "room_type": "phòng trọ", "avg_price": price, "date": month}
        for month, price in [("2026-09-01", 4_000_000), ("2026-10-01", 4_000_000),
                             ("2027-01-01", 99_000_000)]
    ]
    result = service.predict_price_trend("Q7", as_of=date(2026, 12, 15))
    assert result.forecast_month == "2027-01"
    assert result.forecast_horizon_months == 3
    assert result.comparison_month == "2026-12"
    assert result.comparison_price == 4_600_000
    assert result.predicted_next_month == 4_150_000
    assert result.change_percentage == -9.78
    assert result.confidence_interval == [3_900_000, 4_400_000]
    assert result.observed_month == "2026-10"
    assert result.current_avg_price == 4_000_000
    assert [row.month for row in result.price_history] == ["2026-09", "2026-10"]


def test_multi_month_evaluation_does_not_see_intermediate_prices():
    frame = chronological_splits(prepare_feature_frame(load_csv(DATA_PATH)))
    model = SeasonalPriceModel().fit(frame[frame.split == "train"])
    sample = frame[frame.split == "test"].groupby(["district", "room_type"]).head(3).copy()
    actual, predicted = projections_at_horizon(model, sample, 3)
    assert len(actual) == 33
    sample.loc[sample.date > sample.date.min(), LAG_COLUMNS] *= 10
    _, changed = projections_at_horizon(model, sample, 3)
    np.testing.assert_array_equal(changed, predicted)


def test_forecast_uses_vietnam_local_month_at_utc_year_boundary(monkeypatch):
    from app.services import price_service as module

    class LocalClock(datetime):
        @classmethod
        def now(cls, tz=None):
            return datetime(2026, 12, 31, 17, 1, tzinfo=timezone.utc).astimezone(tz)

    monkeypatch.setattr(module, "datetime", LocalClock)
    result = module.price_service.predict_price_trend("Quận 7")
    assert result.comparison_month == "2027-01"
    assert result.forecast_month == "2027-02"
    assert result.forecast_horizon_months == 4


def test_longer_projection_does_not_reuse_a_one_month_error_band():
    result = PricePredictionService().predict_price_trend("q7", as_of=date(2027, 4, 1))
    assert result.forecast_month == "2027-05"
    assert result.predicted_next_month > 0
    assert result.confidence_interval == []
