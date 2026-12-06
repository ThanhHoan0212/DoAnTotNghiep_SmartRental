"""Shared, deterministic evaluation and report utilities (no serving side effects)."""
import hashlib
import json
import platform
from pathlib import Path

import numpy as np
import pandas as pd
import sklearn
from sklearn.metrics import (
    average_precision_score, balanced_accuracy_score, confusion_matrix, f1_score,
    mean_absolute_error, mean_squared_error, precision_score, r2_score,
    recall_score, roc_auc_score,
)

SEED = 42
REPORTS_DIR = Path(__file__).resolve().parents[2] / "reports"


def load_csv(path):
    """Accept the padded CSV headers/values present in the checked-in history."""
    frame = pd.read_csv(path, skipinitialspace=True)
    frame.columns = frame.columns.str.strip()
    for column in frame.select_dtypes(include="object"):
        frame[column] = frame[column].str.strip()
    return frame


def provenance(path: Path) -> dict:
    base = Path(__file__).resolve().parents[2]
    source_files = ["app/ml/evaluation.py", "app/ml/train_fraud_detection.py",
                    "app/ml/train_price_prediction.py", "app/services/fraud_service.py",
                    "app/models/price_model.py", "app/schemas/fraud.py"]
    return {
        "dataset": path.name,
        "sha256": hashlib.sha256(path.read_bytes()).hexdigest(),
        "data_source": "synthetic",
        "seed": SEED,
        "source_sha256": {name: hashlib.sha256((base / name).read_bytes()).hexdigest() for name in source_files},
        "versions": {"python": platform.python_version(), "numpy": np.__version__,
                     "pandas": pd.__version__, "scikit_learn": sklearn.__version__},
    }


def write_report(path: Path, report: dict):
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(report, indent=2, ensure_ascii=False, allow_nan=False) + "\n", encoding="utf-8")


def classification_metrics(y, predictions, scores) -> dict:
    y = np.asarray(y)
    two_classes = len(np.unique(y)) == 2
    return {
        "n": len(y), "positive_count": int(y.sum()),
        "precision": float(precision_score(y, predictions, zero_division=0)),
        "recall": float(recall_score(y, predictions, zero_division=0)),
        "f1": float(f1_score(y, predictions, zero_division=0)),
        "balanced_accuracy": float(balanced_accuracy_score(y, predictions)),
        "roc_auc": float(roc_auc_score(y, scores)) if two_classes else None,
        "average_precision": float(average_precision_score(y, scores)) if two_classes else None,
        "confusion_matrix": confusion_matrix(y, predictions, labels=[0, 1]).tolist(),
    }


def regression_metrics(y, predictions) -> dict:
    y, predictions = np.asarray(y), np.asarray(predictions)
    return {
        "n": len(y), "mae_vnd": float(mean_absolute_error(y, predictions)),
        "rmse_vnd": float(np.sqrt(mean_squared_error(y, predictions))),
        "mape_percent": float(np.mean(np.abs((y - predictions) / y)) * 100),
        "r2": float(r2_score(y, predictions)) if len(y) > 1 else None,
    }


def calibration_radius(y, predictions, coverage=0.95) -> float:
    """Finite sample corrected residual quantile; held-out calibration only."""
    residuals = np.sort(np.abs(np.asarray(y) - np.asarray(predictions)))
    if not len(residuals) or not 0 < coverage < 1:
        raise ValueError("Nonempty calibration data and 0 < coverage < 1 required")
    rank = int(np.ceil((len(residuals) + 1) * coverage))
    if rank > len(residuals):
        raise ValueError("Not enough calibration samples for the requested coverage")
    return float(residuals[rank - 1])
