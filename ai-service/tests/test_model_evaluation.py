"""Guard against the leakage and split mistakes that invalidated old scores."""
import numpy as np
import pandas as pd
import pytest

from app.ml.evaluation import calibration_radius, load_csv, regression_metrics
from app.ml.train_fraud_detection import (
    DATA_PATH as FRAUD_DATA, content_group, extract_features, fit_fraud_pipeline, split_fraud_data,
)
from app.ml.train_price_prediction import (
    DATA_PATH as PRICE_DATA, chronological_splits, encode_frame, make_encoder,
    prepare_feature_frame, rolling_backtest, compute_latest_district_stats,
)


def test_source_copy_groups_never_cross_splits_and_split_is_reproducible():
    raw = load_csv(FRAUD_DATA)
    split = split_fraud_data(raw)
    assert split.groupby("content_group").split.nunique().max() == 1
    assert content_group("Phòng mẫu", "Mô tả nội dung") == content_group(
        "Phòng mẫu", "Mô tả nội dung (Liên hệ ngay chính chủ).")
    pd.testing.assert_frame_equal(split, split_fraud_data(raw.sample(frac=1, random_state=9)))
    assert set(split.split) == {"train", "validation", "test"}


def test_fraud_preprocessing_cannot_see_held_out_text_price_or_reference():
    split = split_fraud_data(load_csv(FRAUD_DATA))
    train = split[split.split == "train"]
    service = fit_fraud_pipeline(train)
    held = split[split.split != "train"].copy()
    held["title"] = "uniquetokenheldout"
    held["price"] *= 100
    assert "uniquetokenheldout" not in service.tfidf_vectorizer.vocabulary_
    assert set(r["room_id"] for r in service.corpus_listings) <= set(train.room_id)
    for district, group in train[train.is_fraud == 0].groupby("district"):
        assert service.district_stats[district]["median_price_per_m2"] == pytest.approx(
            np.median(group.price / group.area))
    # Serving uses the same feature vector as evaluation, including unseen districts.
    class CaptureModel:
        def decision_function(self, X):
            self.X = X
            return np.zeros(len(X))
    capture = CaptureModel()
    service.iso_forest = capture
    row = train.iloc[0].copy()
    service._check_price_anomaly(row.price, row.area, row.district)
    np.testing.assert_allclose(capture.X, extract_features(pd.DataFrame([row]), service.district_stats))
    score, reasons, details = service._check_price_anomaly(row.price, row.area, "Unseen")
    assert score == 0 and not details["reference_available"]
    assert "district_expected_avg_price" not in details


def test_price_split_uses_common_calendar_and_lags_from_past_only():
    raw = load_csv(PRICE_DATA)
    frame = chronological_splits(prepare_feature_frame(raw.sample(frac=1, random_state=7)))
    train, cal, test = [frame[frame.split == name] for name in ["train", "calibration", "test"]]
    assert train.date.max() < cal.date.min() <= cal.date.max() < test.date.min()
    assert frame.groupby("date").split.nunique().max() == 1
    source = raw.copy()
    source.date = pd.to_datetime(source.date)
    lookup = source.set_index(["district", "room_type", "date"]).avg_price
    for row in frame.itertuples():
        assert row.lag_1_price == lookup[(row.district, row.room_type, row.date - pd.DateOffset(months=1))]
    changed = raw.copy()
    changed.loc[pd.to_datetime(changed.date) >= cal.date.min(), "avg_price"] *= 10
    changed_frame = chronological_splits(prepare_feature_frame(changed))
    encoder = make_encoder(train)
    np.testing.assert_array_equal(encode_frame(train, encoder), encode_frame(changed_frame[changed_frame.split == "train"], encoder))


def test_backtest_is_before_calibration_and_never_trains_on_future():
    frame = chronological_splits(prepare_feature_frame(load_csv(PRICE_DATA)))
    train = frame[frame.split == "train"]
    folds = rolling_backtest(train)
    assert len(folds) == 3
    for fold in folds:
        assert fold["train_end"] < fold["validation_start"] <= fold["validation_end"]
        assert pd.Timestamp(fold["validation_end"]) <= train.date.max()


def test_invalid_monthly_series_are_rejected():
    raw = load_csv(PRICE_DATA)
    with pytest.raises(ValueError, match="Duplicate"):
        prepare_feature_frame(pd.concat([raw, raw.iloc[:1]]))
    with pytest.raises(ValueError, match="Nonconsecutive"):
        prepare_feature_frame(raw.drop(index=1))


def test_calibration_uses_finite_sample_residual_rank_and_metrics_units():
    assert calibration_radius(np.arange(1, 101), np.zeros(100)) == 96
    with pytest.raises(ValueError, match="Not enough"):
        calibration_radius([1, 2], [0, 0])
    m = regression_metrics([100, 200], [110, 180])
    assert m["mae_vnd"] == 15
    assert m["mape_percent"] == pytest.approx(10)
    stats = compute_latest_district_stats(load_csv(PRICE_DATA))
    assert all(s["sample_count"] == 3 for s in stats.values())
