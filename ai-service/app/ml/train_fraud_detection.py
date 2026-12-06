"""Leakage-safe benchmark of Isolation Forest and the actual fraud API pipeline."""
import argparse
import hashlib
import re
import unicodedata
from pathlib import Path

import joblib
import numpy as np
import pandas as pd
from sklearn.ensemble import IsolationForest
from sklearn.feature_extraction.text import TfidfVectorizer
from sklearn.model_selection import StratifiedGroupKFold

from app.ml.evaluation import REPORTS_DIR, SEED, classification_metrics, load_csv, provenance, write_report
from app.ml.generate_fraud_data import generate_synthetic_dataset
from app.schemas.fraud import FraudCheckRequest
from app.services.fraud_service import FRAUD_FLAG_THRESHOLD, FraudDetectionService

BASE_DIR = Path(__file__).resolve().parents[2]
DATA_PATH = BASE_DIR / "data" / "synthetic_listings.csv"
MODELS_DIR = BASE_DIR / "app" / "models"


def compute_district_price_stats(df: pd.DataFrame) -> dict:
    """Reference market uses labelled normal TRAIN records only."""
    stats = {}
    for district, group in df[df["is_fraud"] == 0].groupby("district"):
        values = (group["price"] / group["area"]).to_numpy()
        q1, q3 = np.percentile(values, [25, 75])
        stats[district] = {
            "data_source": "synthetic",
            "mean_price_per_m2": float(values.mean()),
            "std_price_per_m2": float(values.std()),
            "median_price_per_m2": float(np.median(values)),
            "q1_price_per_m2": float(q1), "q3_price_per_m2": float(q3),
            "iqr_price_per_m2": float(q3 - q1),
            "lower_bound_price_per_m2": float(max(0, q1 - 1.5 * (q3 - q1))),
            "upper_bound_price_per_m2": float(q3 + 1.5 * (q3 - q1)),
            "mean_price": float(group["price"].mean()),
            "median_price": float(group["price"].median()),
            "mean_area": float(group["area"].mean()), "sample_count": len(group),
        }
    return stats


def extract_features(df: pd.DataFrame, district_stats: dict) -> np.ndarray:
    features = []
    for row in df.itertuples():
        stat = district_stats.get(row.district, {})
        median = stat.get("median_price_per_m2", 200000.)
        mean = stat.get("mean_price_per_m2", 200000.)
        std = stat.get("std_price_per_m2", 60000.)
        value = row.price / row.area
        features.append([np.log1p(row.price), row.area, value,
                         value / median if median > 0 else 1.,
                         (value - mean) / std if std > 0 else 0.])
    return np.asarray(features)


def content_group(title, description):
    # Keep synthetic source/copy and exact duplicates together, including mixed labels.
    text = unicodedata.normalize("NFC", f"{title} {description}").casefold()
    text = text.replace(" (liên hệ ngay chính chủ).", "")
    text = re.sub(r"\s+", " ", text).strip()
    return hashlib.sha256(text.encode("utf-8")).hexdigest()


def split_fraud_data(df):
    if df["room_id"].duplicated().any() or not df["is_fraud"].isin([0, 1]).all():
        raise ValueError("Unique room_id and binary labels required")
    if df[["title", "description", "price", "area", "district", "is_fraud"]].isna().any().any():
        raise ValueError("Missing fraud input values")
    if not np.isfinite(df[["price", "area"]].to_numpy()).all() or (df[["price", "area"]] <= 0).any().any():
        raise ValueError("Price and area must be finite and positive")
    df = df.sort_values("room_id").reset_index(drop=True).copy()
    df["content_group"] = [content_group(t, d) for t, d in zip(df.title, df.description)]
    splitter = StratifiedGroupKFold(n_splits=5, shuffle=True, random_state=SEED)
    df["split"] = "train"
    for fold, (_, indices) in enumerate(splitter.split(df, df.is_fraud, groups=df.content_group)):
        if fold < 2:
            df.loc[indices, "split"] = "test" if fold == 0 else "validation"
    return df


def fit_fraud_pipeline(train):
    service = FraudDetectionService(load_artifacts=False)
    service.district_stats = compute_district_price_stats(train)
    service.tfidf_vectorizer = TfidfVectorizer(max_features=2500, ngram_range=(1, 2), min_df=2)
    service.tfidf_vectorizer.fit((train.title + " " + train.description).tolist())
    service.corpus_listings = train[train.is_fraud == 0].head(500)[
        ["room_id", "title", "description", "district", "price", "area"]].to_dict("records")
    texts = [f"{r['title']} {r['description']}" for r in service.corpus_listings]
    service.corpus_tfidf_matrix = service.tfidf_vectorizer.transform(texts)
    service.iso_forest = IsolationForest(
        n_estimators=150, max_samples="auto",
        contamination=float(np.clip(train.is_fraud.mean(), 0.001, 0.5)),
        random_state=SEED, n_jobs=1,
    ).fit(extract_features(train, service.district_stats))
    return service


def pipeline_predictions(service, df):
    # Public service entry point, not a reimplementation of scoring.
    responses = [service.check_listing(FraudCheckRequest(**row)) for row in df[
        ["room_id", "title", "description", "district", "price", "area"]].to_dict("records")]
    return np.asarray([int(r.is_fraud) for r in responses]), np.asarray([r.fraud_score for r in responses])


def train_and_evaluate(data_path=DATA_PATH, reports_dir=REPORTS_DIR, export_models=False):
    data_path, reports_dir = Path(data_path), Path(reports_dir)
    if not data_path.exists():
        generate_synthetic_dataset(output_path=str(data_path))
    data = split_fraud_data(load_csv(data_path))
    train = data[data.split == "train"]
    service = fit_fraud_pipeline(train)
    # Rules-only ablation shares exactly the same training corpus/statistics.
    rules = FraudDetectionService(load_artifacts=False)
    rules.district_stats = service.district_stats
    rules.tfidf_vectorizer = service.tfidf_vectorizer
    rules.corpus_listings = service.corpus_listings
    rules.corpus_tfidf_matrix = service.corpus_tfidf_matrix
    report = {
        "task": "fraud_detection", "provenance": provenance(data_path),
        "protocol": "grouped_stratified_60_20_20_approximate",
        "grouping": "NFC normalized exact text and synthetic source/copy suffix; no group overlaps",
        "positive_class": 1, "confusion_matrix_order": [["TN", "FP"], ["FN", "TP"]],
        "threshold": FRAUD_FLAG_THRESHOLD, "threshold_selection": "fixed existing API threshold; no test tuning",
        "hyperparameters": service.iso_forest.get_params(),
        "preprocessing": "district stats, TF-IDF and reference corpus fitted on train only; normal labels used for market reference",
        "limitations": [
            "Synthetic labels generated by rules; scores do not establish real-world fraud detection quality.",
            "Source/copy groups are held out together: duplicate sources in test are absent from reference corpus.",
            "Template similarity can flag normal listings; see false positives and per-type recall.",
            "No posting timestamps: grouped holdout is not a temporal deployment test.",
        ],
        "splits": {}, "results": {},
    }
    output = []
    for name in ["train", "validation", "test"]:
        subset = data[data.split == name]
        report["splits"][name] = {"n": len(subset), "positive_count": int(subset.is_fraud.sum()),
                                 "groups": int(subset.content_group.nunique())}
        if name == "train":
            continue
        X, y = extract_features(subset, service.district_stats), subset.is_fraud.to_numpy()
        iso_scores = -service.iso_forest.decision_function(X)
        hybrid_pred, hybrid_scores = pipeline_predictions(service, subset)
        rule_pred, rule_scores = pipeline_predictions(rules, subset)
        report["results"][name] = {
            "majority_normal": classification_metrics(y, np.zeros(len(y)), np.zeros(len(y))),
            "rules_only": classification_metrics(y, rule_pred, rule_scores),
            "isolation_forest": classification_metrics(y, (iso_scores > 0).astype(int), iso_scores),
            "served_hybrid": classification_metrics(y, hybrid_pred, hybrid_scores),
        }
        result = subset[["room_id", "district", "fraud_type", "is_fraud", "split", "content_group"]].copy()
        result["hybrid_prediction"], result["hybrid_score"] = hybrid_pred, hybrid_scores
        result["rules_prediction"], result["isolation_score"] = rule_pred, iso_scores
        report["results"][name]["hybrid_by_type"] = {
            str(kind): {"n": len(group), "flag_rate": float(group.hybrid_prediction.mean())}
            for kind, group in result.groupby("fraud_type")
        }
        output.append(result)
    reports_dir.mkdir(parents=True, exist_ok=True)
    data[["room_id", "split", "content_group", "is_fraud"]].to_csv(reports_dir / "fraud_splits.csv", index=False)
    pd.concat(output).to_csv(reports_dir / "fraud_predictions.csv", index=False)
    write_report(reports_dir / "fraud_evaluation.json", report)
    if export_models:
        MODELS_DIR.mkdir(parents=True, exist_ok=True)
        for filename, artifact in [
            ("district_price_stats.joblib", service.district_stats),
            ("fraud_isolation_forest.joblib", service.iso_forest),
            ("fraud_tfidf_vectorizer.joblib", service.tfidf_vectorizer),
            ("existing_listings_corpus.joblib", service.corpus_listings),
        ]:
            joblib.dump(artifact, MODELS_DIR / filename)
    print("Fraud test:", report["results"]["test"]["served_hybrid"])
    return report


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--data", type=Path, default=DATA_PATH)
    parser.add_argument("--reports-dir", type=Path, default=REPORTS_DIR)
    parser.add_argument("--export-models", action="store_true", help="Replace serving artifacts with evaluated train-only artifacts")
    args = parser.parse_args()
    train_and_evaluate(args.data, args.reports_dir, args.export_models)
