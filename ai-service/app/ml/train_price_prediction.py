"""One-month-ahead rental benchmark with shared calendar cutoffs and train-only fitting."""
import argparse
from pathlib import Path

import joblib
import numpy as np
import pandas as pd
from sklearn.ensemble import GradientBoostingRegressor
from sklearn.model_selection import TimeSeriesSplit

from app.ml.evaluation import REPORTS_DIR, SEED, calibration_radius, load_csv, provenance, regression_metrics, write_report
from app.ml.generate_price_history import generate_price_history_dataset
from app.models.price_model import (
    HISTORY_MONTHS, PRICE_STEP, PriceFeatureEncoder, SeasonalPriceModel, price_bounds, round_rent,
)

BASE_DIR = Path(__file__).resolve().parents[2]
DATA_PATH = BASE_DIR / "data" / "historical_rental_prices.csv"
MODELS_DIR = BASE_DIR / "app" / "models"
MODEL_PARAMS = dict(n_estimators=120, learning_rate=0.08, max_depth=4, random_state=SEED)
LAG_COLUMNS = [f"lag_{k}_price" for k in range(1, HISTORY_MONTHS + 1)]


def attach_price_lags(data):
    """Build a new history after each gap, including gaps caused by low listing counts."""
    data = data.sort_values(["district", "room_type", "date"]).copy()
    keys = [data.district, data.room_type]
    month_index = data.date.dt.year * 12 + data.date.dt.month
    run = month_index.groupby(keys).diff().ne(1).cumsum()
    prices = data.avg_price.groupby(run)
    for i, column in enumerate(LAG_COLUMNS, start=1):
        data[column] = prices.shift(i)
    data["lag_change_rate"] = data.lag_1_price / data.lag_2_price - 1
    data["month"] = data.date.dt.month
    data["is_student_season"] = data.month.isin([8, 9, 10]).astype(int)
    data["is_tet_season"] = data.month.isin([1, 2]).astype(int)
    return data[data.lag_2_price.notna()].copy()


def prepare_feature_frame(df):
    df = df.copy()
    df["date"] = pd.to_datetime(df["date"], errors="raise")
    if df[["district", "room_type", "date", "avg_price"]].isna().any().any():
        raise ValueError("Missing price inputs")
    if not np.isfinite(df.avg_price).all() or (df.avg_price <= 0).any():
        raise ValueError("Prices must be finite and positive")
    if df.duplicated(["district", "room_type", "date"]).any():
        raise ValueError("Duplicate monthly observations")
    for (district, room_type), group in df.groupby(["district", "room_type"]):
        group = group.sort_values("date").copy()
        expected = pd.date_range(group.date.min(), group.date.max(), freq="MS")
        if list(group.date) != list(expected):
            raise ValueError(f"Nonconsecutive monthly series: {district}/{room_type}")
    result = attach_price_lags(df).sort_values(["date", "district", "room_type"]).reset_index(drop=True)
    if result.empty:
        raise ValueError("At least three months per series required")
    return result


def make_encoder(train):
    return PriceFeatureEncoder(districts=train.district.unique().tolist(), room_types=train.room_type.unique().tolist())


def encode_frame(frame, encoder):
    return np.asarray([encoder.transform_single(
        district=r.district, room_type=r.room_type, month=r.month,
        is_student_season=r.is_student_season, is_tet_season=r.is_tet_season,
        lag_1_price=r.lag_1_price, lag_change_rate=r.lag_change_rate,
    ) for r in frame.itertuples()])


def prepare_time_series_features(df, encoder):
    frame = prepare_feature_frame(df)
    return encode_frame(frame, encoder), frame.avg_price.to_numpy(), frame.date.dt.strftime("%Y-%m-%d").tolist()


def chronological_splits(frame):
    # Split distinct months, never row offsets in the concatenated district panel.
    months = sorted(frame.date.unique())
    train_end, validation_end = int(len(months) * .6), int(len(months) * .8)
    if train_end < 7 or validation_end - train_end < 2 or len(months) - validation_end < 2:
        raise ValueError("At least 12 target months required for train/calibration/test and backtesting")
    result = frame.copy()
    result["split"] = np.where(result.date < months[train_end], "train",
                               np.where(result.date < months[validation_end], "calibration", "test"))
    return result


def rounded_prediction(model, X):
    return round_rent(model.predict(X))


def seasonal_prediction(model, frame):
    return round_rent(model.predict(frame.month, frame[LAG_COLUMNS]))


def projections_at_horizon(model, frame, horizon):
    """Hold the origin fixed. No observed price from an intervening month is an input."""
    ordered = frame.sort_values(["district", "room_type", "date"])
    groups = ordered.groupby(["district", "room_type"])
    end_date = groups.date.shift(1 - horizon)
    future_price = groups.avg_price.shift(1 - horizon)
    eligible = end_date == ordered.date + pd.DateOffset(months=horizon - 1)
    origins = ordered[eligible]
    predictions = model.forecast(origins.month.to_numpy(), origins[LAG_COLUMNS], horizon)[:, -1]
    return future_price[eligible].to_numpy(), predictions


def evaluate_horizons(model, calibration, test):
    """Estimate a separate relative error for each horizon supported by calibration."""
    results = {}
    for horizon in range(1, calibration.date.nunique() + 1):
        actual, predictions = projections_at_horizon(model, calibration, horizon)
        if len(actual) < 19:  # Fewer samples cannot give a finite corrected 95th percentile.
            break
        radius = calibration_radius(actual / predictions, np.ones(len(actual)))
        summary = {"calibration_n": len(actual), "relative_radius": radius}
        actual, predictions = projections_at_horizon(model, test, horizon)
        if len(actual):
            low, high = price_bounds(predictions, predictions * radius)
            summary["test"] = regression_metrics(actual, predictions)
            summary["test_coverage"] = float(np.mean((low <= actual) & (actual <= high)))
        results[horizon] = summary
    return results


def rolling_backtest(train):
    months = np.asarray(sorted(train.date.unique()))
    results = []
    for fold, (past, future) in enumerate(TimeSeriesSplit(n_splits=3, test_size=2).split(months), 1):
        fit = train[train.date.isin(months[past])]
        check = train[train.date.isin(months[future])]
        encoder = make_encoder(fit)
        model = GradientBoostingRegressor(**MODEL_PARAMS).fit(encode_frame(fit, encoder), fit.avg_price)
        seasonal = SeasonalPriceModel().fit(fit)
        results.append({
            "fold": fold, "train_start": fit.date.min().strftime("%Y-%m-%d"),
            "train_end": fit.date.max().strftime("%Y-%m-%d"),
            "validation_start": check.date.min().strftime("%Y-%m-%d"),
            "validation_end": check.date.max().strftime("%Y-%m-%d"),
            "seasonal_smoothing": regression_metrics(check.avg_price, seasonal_prediction(seasonal, check)),
            "gradient_boosting": regression_metrics(check.avg_price, rounded_prediction(model, encode_frame(check, encoder))),
            "previous_month": regression_metrics(check.avg_price, check.lag_1_price),
        })
    return results


def compute_latest_district_stats(df):
    latest = df[df.date == df.date.max()]
    stats = {}
    for district, group in latest.groupby("district"):
        stats[district] = {
            "district": district, "avg_price": round(float(group.avg_price.mean())),
            "min_price": float(group.avg_price.min()), "max_price": float(group.avg_price.max()),
            "avg_price_per_m2": round(float(group.avg_price_per_m2.mean())),
            # These are aggregated series records, not a fabricated number of listings.
            "sample_count": len(group), "latest_month_date": str(df.date.max()),
        }
    return stats


def train_and_evaluate(data_path=DATA_PATH, reports_dir=REPORTS_DIR, export_models=False):
    data_path, reports_dir = Path(data_path), Path(reports_dir)
    # No implicit generation at a different path for custom input.
    if not data_path.exists():
        if data_path != DATA_PATH:
            raise FileNotFoundError(data_path)
        generate_price_history_dataset()
    raw = load_csv(data_path)
    frame = chronological_splits(prepare_feature_frame(raw))
    train = frame[frame.split == "train"]
    calibration = frame[frame.split == "calibration"]
    test = frame[frame.split == "test"]
    encoder = make_encoder(train)
    baseline = GradientBoostingRegressor(**MODEL_PARAMS).fit(encode_frame(train, encoder), train.avg_price)
    model = SeasonalPriceModel().fit(train)
    cal_predictions = seasonal_prediction(model, calibration)
    # Calibrate a relative error so higher rents can have wider VND intervals.
    horizons = evaluate_horizons(model, calibration, test)
    if not horizons:
        raise ValueError("Not enough calibration samples to estimate a prediction interval")
    relative_radius = horizons[1]["relative_radius"]
    predictions = seasonal_prediction(model, test)
    baseline_predictions = rounded_prediction(baseline, encode_frame(test, encoder))
    metrics = regression_metrics(test.avg_price, predictions)
    lower, upper = price_bounds(predictions, predictions * relative_radius)
    source = "synthetic" if data_path.resolve() == DATA_PATH.resolve() else "custom"
    report = {
        "task": "rental_price_prediction", "provenance": {**provenance(data_path), "data_source": source},
        "protocol": "common_calendar_60_20_20_month_split",
        "forecast_horizon_months": 1,
        "multi_month_forecasts": horizons,
        "forecast_mode": "frozen train-only model; rolling one-step evaluation using observed prior months, no refit",
        "model": "seasonal_smoothing", "hyperparameters": {"decay": model.decay, "max_lags": HISTORY_MONTHS},
        "gradient_boosting_baseline": MODEL_PARAMS, "rounding_vnd": PRICE_STEP,
        "splits": {name: {"n": len(group), "months": int(group.date.nunique()),
                          "start": group.date.min().strftime("%Y-%m-%d"),
                          "end": group.date.max().strftime("%Y-%m-%d")}
                   for name, group in frame.groupby("split")},
        "backtest_train_only": rolling_backtest(train),
        "calibration": {"seasonal_smoothing": regression_metrics(calibration.avg_price, cal_predictions),
                        "gradient_boosting": regression_metrics(calibration.avg_price, rounded_prediction(
                            baseline, encode_frame(calibration, encoder))),
                        "previous_month": regression_metrics(calibration.avg_price, calibration.lag_1_price)},
        "test": {"seasonal_smoothing": metrics,
                 "gradient_boosting": regression_metrics(test.avg_price, baseline_predictions),
                 "previous_month": regression_metrics(test.avg_price, test.lag_1_price)},
        "prediction_interval": {
            "method": "held_out_absolute_relative_error_quantile_with_outward_rounding",
            "nominal_coverage": .95, "calibration_n": len(calibration), "relative_radius": relative_radius,
            "test_empirical_coverage": float(np.mean((test.avg_price >= lower) & (test.avg_price <= upper))),
            "test_mean_width_vnd": float(np.mean(upper - lower)),
            "guarantee": "No guaranteed 95% coverage under temporal dependence or distribution shift",
        },
        "limitations": ["Monthly aggregates may differ from signed lease prices.",
                        "Multi-month errors are reported separately at each supported horizon.",
                        "Temporal backtest may expose seasonal drift; report each fold, including poor results.",
                        "Each forecast uses only the preceding consecutive observations in its own series."],
    }
    output = test[["date", "district", "room_type", "avg_price", "lag_1_price"]].copy()
    output["prediction"], output["interval_lower"], output["interval_upper"] = predictions, lower, upper
    output["gradient_boosting"] = baseline_predictions
    for column in ["district", "room_type", "date"]:
        report[f"test_by_{column}"] = {
            str(key): {"seasonal_smoothing": regression_metrics(group.avg_price, group.prediction),
                       "gradient_boosting": regression_metrics(group.avg_price, group.gradient_boosting),
                       "previous_month": regression_metrics(group.avg_price, group.lag_1_price)}
            for key, group in output.groupby(column)
        }
    reports_dir.mkdir(parents=True, exist_ok=True)
    frame[["date", "district", "room_type", "split", "avg_price", *LAG_COLUMNS, "lag_change_rate"]].to_csv(
        reports_dir / "price_splits.csv", index=False)
    output.to_csv(reports_dir / "price_predictions.csv", index=False)
    write_report(reports_dir / "price_evaluation.json", report)
    if export_models:
        MODELS_DIR.mkdir(parents=True, exist_ok=True)
        joblib.dump({"regressor": model, "rmse": report["calibration"]["seasonal_smoothing"]["rmse_vnd"],
                     "radius_by_horizon": {k: v["relative_radius"] for k, v in horizons.items()},
                     "relative_radius": relative_radius, "interval_method": report["prediction_interval"]["method"],
                     "data_source": source, "train_end": report["splits"]["train"]["end"],
                     "recent_observations": raw.sort_values("date").groupby(
                         ["district", "room_type"]).tail(HISTORY_MONTHS).to_dict("records")},
                    MODELS_DIR / "price_prediction_model.joblib")
        joblib.dump(encoder, MODELS_DIR / "price_feature_encoder.joblib")
        joblib.dump(compute_latest_district_stats(raw), MODELS_DIR / "price_district_market_stats.joblib")
    print("Price test:", report["test"])
    return report


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--data", type=Path, default=DATA_PATH)
    parser.add_argument("--reports-dir", type=Path, default=REPORTS_DIR)
    parser.add_argument("--export-models", action="store_true", help="Replace serving artifacts with evaluated train-only model")
    args = parser.parse_args()
    train_and_evaluate(args.data, args.reports_dir, args.export_models)
