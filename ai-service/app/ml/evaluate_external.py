"""Reproduce SmartRental's independent offline evaluation. Network access is opt-in."""
import argparse
import hashlib
import json
import platform
from pathlib import Path

import numpy as np
import pandas as pd
import pydantic
import sklearn

from app.core.config import settings
from app.ml.evaluation import REPORTS_DIR, SEED, write_report
from app.ml.external_data import BASE, SOURCES, load_history, load_rooms, read_source
from app.ml.external_tasks import evaluate_duplicates, evaluate_prices, evaluate_ranking
from app.ml.search_benchmark import evaluate_search, scenarios

OUTPUT = REPORTS_DIR / "external"
CACHE = Path.home() / ".cache" / "smartrental" / "external"


def provenance(dev):
    files = ["ml/evaluate_external.py", "ml/external_data.py", "ml/search_benchmark.py",
             "services/nlp_service.py", "services/chatbot_service.py"]
    if not dev:
        files.extend(["ml/external_tasks.py", "ml/external_report.py", "ml/train_price_prediction.py",
                      "ml/evaluation.py", "models/price_model.py", "services/fraud_service.py",
                      "services/recommendation_service.py", "services/price_service.py"])
    paths = {"app/" + name: BASE / "app" / name for name in files}
    for name in ["synthetic_listings.csv", "recommendation_rooms_catalog.json"]:
        paths["data/" + name] = BASE / "data" / name
    if not dev:
        for name in ["price_prediction_model.joblib", "price_feature_encoder.joblib"]:
            paths[name] = settings.MODELS_DIR / name
    return {
        "protocol": 1, "seed": SEED, "search_seed": 173 if dev else 317,
        "versions": {"python": platform.python_version(), "numpy": np.__version__,
                     "pandas": pd.__version__, "scikit_learn": sklearn.__version__, "pydantic": pydantic.__version__},
        "sha256": {name: hashlib.sha256(path.read_bytes()).hexdigest() for name, path in paths.items()},
        "sources": {k: {"url": "https://www.kaggle.com/datasets/" + slug, "version": v,
                        "member": member, "sha256": digest}
                    for k, (slug, v, member, digest) in SOURCES.items() if not dev or k == "rooms"},
    }


def search_records(rows):
    for row in rows:
        # Rebuild every label with scenarios(). Keep the actual filters only for failed cases.
        out = {key: value for key, value in row.items() if key not in ("parsed", "expected")}
        if row["wrong"]:
            for key in ("expected", "parsed"):
                out[key] = json.dumps(row[key], ensure_ascii=False, separators=(",", ":"))
        yield out


def first_scores(search, info):
    """Only compare with the archived first run when both questions and cohorts agree."""
    archive = json.loads((OUTPUT / "first_pass.json").read_text(encoding="utf8"))
    if archive["splits"] != info["splits"]:
        raise ValueError("Historical split mismatch. Review the protocol before comparing results.")
    for version in ("before", "primary"):
        previous = archive[version]["test"]
        if (previous["questions_sha256"] != search["questions_sha256"]
                or previous["chat"]["n"] != search["chat"]["n"]
                or previous["chat"]["nonempty"] != search["chat"]["nonempty"]):
            raise ValueError("Incompatible search benchmark")
    return archive


def run(cache, output, download=False, dev=False):
    report = {"metadata": provenance(dev)}
    splits, report["rooms"] = load_rooms(read_source(cache, "rooms", download))
    split = "dev" if dev else "test"
    if {q for _, q, _ in scenarios("dev")}.intersection(q for _, q, _ in scenarios("test")):
        raise ValueError("Question overlap")
    search, rows = evaluate_search(splits[split], split)
    report[split] = search
    if dev:
        write_report(output / "dev.json", report)
        pd.DataFrame(search_records(rows)).to_csv(output / "dev.csv", index=False, lineterminator="\n")
        return

    from app.ml.external_report import render
    first = first_scores(search, report["rooms"])
    monthly, report["history"] = load_history(read_source(cache, "history", download))
    report["price"], price = evaluate_prices(monthly)
    report["duplicates"], duplicates = evaluate_duplicates(splits["test"])
    report["ranking"], ranking = evaluate_ranking(splits["history"], splits["test"])
    text = render(report, first)
    write_report(output / "metrics.json", report)
    for name, records in [("search", search_records(rows)), ("prices", price),
                          ("duplicates", duplicates), ("ranking", ranking)]:
        pd.DataFrame(records).to_csv(output / f"{name}.csv", index=False, lineterminator="\n")
    if output.resolve() != OUTPUT.resolve():
        write_report(output / "first_pass.json", first)
    (output / "summary.md").write_text(text, encoding="utf-8", newline="\n")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--download", action="store_true", help="Fetch missing pinned Kaggle archives")
    parser.add_argument("--cache-dir", type=Path, default=CACHE)
    parser.add_argument("--reports-dir", type=Path, default=OUTPUT)
    parser.add_argument("--dev", action="store_true", help="Score development queries only")
    args = parser.parse_args()
    run(args.cache_dir, args.reports_dir, args.download, args.dev)
    print(args.reports_dir / ("dev.json" if args.dev else "summary.md"))


if __name__ == "__main__":
    main()
