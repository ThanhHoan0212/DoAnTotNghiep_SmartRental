"""External ranking, duplicate screening and rolling one-step rental-price checks."""
from collections import defaultdict
from math import log2
import random

import numpy as np
import pandas as pd
from sklearn.ensemble import GradientBoostingRegressor

from app.ml.evaluation import SEED, classification_metrics, regression_metrics
from app.ml.external_data import normalize
from app.ml.train_price_prediction import (
    MODEL_PARAMS, attach_price_lags, encode_frame, make_encoder, rounded_prediction, seasonal_prediction,
)
from app.models.price_model import SeasonalPriceModel
from app.schemas.fraud import FraudCheckRequest, ListingReference
from app.schemas.recommendation import PersonalizedRecommendRequest, RoomFeatureItem
from app.services.fraud_service import FraudDetectionService
from app.services.price_service import price_service
from app.services.recommendation_service import recommendation_service


def unique_listings(rooms):
    """Do not reward a ranker for recommending the same copy five times."""
    titles, texts = set(), set()
    for room in rooms:
        title, text = normalize(room.title), normalize(room.text)
        if title in titles or (text and text in texts):
            continue
        titles.add(title)
        texts.add(text)
        yield room


def metrics_at_5(ids, relevant):
    if len(ids) != 5 or len(set(ids)) != 5:
        raise ValueError("Expected exactly five different recommendations")
    gains = [int(i in relevant) for i in ids]
    ideal = sum(1 / log2(i + 2) for i in range(min(5, len(relevant))))
    return {"precision": sum(gains) / 5, "hit": int(any(gains)),
            "ndcg": sum(g / log2(i + 2) for i, g in enumerate(gains)) / ideal if ideal else 0.0}


def feature(room):
    return RoomFeatureItem(room_id=room.key, title="Tin", price=room.price, area=room.area,
                           district=room.district, amenities=[room.furnishings] if room.furnishings else [])


def evaluate_ranking(history, candidates):
    rng = random.Random(SEED)
    pool = [feature(r) for r in unique_listings(candidates)]
    profiles = rng.sample([feature(r) for r in unique_listings(history)], 400)
    if {r.room_id for r in pool} & {r.room_id for r in profiles}:
        raise ValueError("Profile overlap with candidates")
    rows = []
    for i, reference in enumerate(profiles):
        sample = rng.sample(pool, 300)
        # A proxy task, not observed clicks. Relevance labels are never passed as search_matches.
        relevant = {r.room_id for r in sample if r.district == reference.district
                    and abs(r.price - reference.price) <= reference.price * .20
                    and abs(r.area - reference.area) <= reference.area * .25}
        response = recommendation_service.get_personalized_recommendations(PersonalizedRecommendRequest(
            user_id=f"profile-{i}", limit=5, favorite_room_ids=[reference.room_id],
            reference_rooms=[reference], candidate_rooms=sample))
        scored = response.recommended_room_ids
        if not set(scored).issubset({r.room_id for r in sample}) or response.strategy != "content_based":
            raise ValueError("Not the expected live recommendation pipeline")
        simple = sorted(sample, key=lambda r: (r.district != reference.district, abs(r.price - reference.price)))
        for method, ids in [("random", [r.room_id for r in sample[:5]]),
                            ("district_price", [r.room_id for r in simple[:5]]), ("content_based", scored)]:
            rows.append(dict(profile=i, method=method, available=len(relevant), **metrics_at_5(ids, relevant)))
    frame = pd.DataFrame(rows)
    # Report all profiles, including those where none of the 300 candidates meets the proxy criteria.
    methods = frame.groupby("method")[["precision", "hit", "ndcg"]].mean().to_dict("index")
    pivot = frame.pivot(index="profile", columns="method", values="ndcg")
    delta = (pivot.content_based - pivot.district_price).to_numpy()
    samples = np.random.default_rng(SEED).choice(delta, size=(2000, len(delta))).mean(axis=1)
    return {"profiles": len(profiles), "pool": len(pool), "per_profile": 300,
            "without_match": sum(r["available"] == 0 for r in rows if r["method"] == "content_based"),
            "metrics_at_5": methods, "ndcg_delta_vs_district_price": float(delta.mean()),
            "paired_bootstrap_95": np.quantile(samples, [.025, .975]).tolist()}, rows


def evaluate_duplicates(rooms):
    # Positive: real reposts with the same substantial normalized body, distinct URL.
    # Negative: unrelated bodies from the same district. Neither label alleges fraud.
    groups, districts = defaultdict(list), defaultdict(list)
    for r in rooms:
        body = normalize(r.text)
        if len(body) >= 120:
            groups[body].append(r)
            districts[r.district].append(r)
    service = FraudDetectionService(load_artifacts=False)
    rng = random.Random(SEED)
    rows = []
    for group in groups.values():
        if len(group) < 2:
            continue
        source, query = group[:2]
        candidates = [r for r in districts[query.district] if normalize(r.text) != normalize(query.text)]
        if len(candidates) < 4:
            continue
        distractors = rng.sample(candidates, 4)
        # Paired comparison: same query, four references, with and without a known copy.
        for expected in (True, False):
            refs = distractors[:3] + [source if expected else distractors[-1]]
            rng.shuffle(refs)
            response = service.check_listing(FraudCheckRequest(
                room_id=query.key, title=query.title, description=query.text, district=query.district,
                price=query.price, area=query.area,
                reference_listings=[ListingReference(room_id=r.key, title=r.title, description=r.text) for r in refs]))
            duplicate = response.details["duplicate_analysis"]
            if not duplicate["checked"]:
                raise ValueError("Duplicate comparison failed")
            rows.append({"pair": len(rows) // 2, "copy_present": int(expected),
                         "same_title": int(any(normalize(r.title) == normalize(query.title) for r in refs)),
                         "similarity": duplicate["max_similarity"], "flagged": int(duplicate["duplicate_score"] > 0),
                         "correct_source": int(expected and duplicate["matched_listing_id"] == source.key)})
    if not rows:
        raise ValueError("No eligible duplicate pairs")
    df = pd.DataFrame(rows)
    return {"unique_pairs": len(rows) // 2, "source_top1": float(df.correct_source.sum() / df.copy_present.sum()),
            "title_only": classification_metrics(df.copy_present, df.same_title, df.same_title),
            "duplicate_module": classification_metrics(df.copy_present, df.flagged, df.similarity)}, rows


def monthly_features(monthly, minimum=5):
    """Use only consecutive months with enough listings. Never fill gaps with future prices."""
    data = monthly[monthly["count"] >= minimum].sort_values(["district", "date"]).copy()
    if data.duplicated(["district", "date"]).any():
        raise ValueError("Duplicate district-month")
    data["room_type"] = "phòng trọ"
    return attach_price_lags(data)


def evaluate_prices(monthly):
    # A new instance of the project's estimator, never the synthetic production artifact.
    data = monthly_features(monthly)
    train = data[data.date < "2022-01-01"]
    test = data[data.date.between("2022-01-01", "2022-07-01")].copy()
    if len(train) < 20 or len(test) < 20 or train.date.max() >= test.date.min():
        raise ValueError("Insufficient or overlapping temporal cohorts")
    encoder = make_encoder(train)
    model = GradientBoostingRegressor(**MODEL_PARAMS).fit(encode_frame(train, encoder), train.avg_price)
    test["gradient_boosting"] = rounded_prediction(model, encode_frame(test, encoder))
    test["prediction"] = seasonal_prediction(SeasonalPriceModel().fit(train), test)
    summary = {"train_start": str(train.date.min().date()), "train_end": str(train.date.max().date()),
               "n_train": len(train), "n_test": len(test), "districts": int(test.district.nunique()),
               "test_start": str(test.date.min().date()), "test_end": str(test.date.max().date()),
               "listings_in_targets": int(test["count"].sum()),
               "seasonal_smoothing": regression_metrics(test.avg_price, test.prediction),
               "gradient_boosting": regression_metrics(test.avg_price, test.gradient_boosting),
               "previous_month": regression_metrics(test.avg_price, test.lag_1_price)}
    # Separate transfer check: use the shipped frozen estimator on supported districts only.
    # Its original synthetic calendar is later than this source. This is NOT a forward backtest.
    if not price_service.encoder or price_service.regressor is None:
        raise ValueError("Missing local price artifacts")
    supported = test.district.isin(price_service.encoder.districts)
    subset = test[supported]
    if isinstance(price_service.regressor, SeasonalPriceModel):
        fixed = seasonal_prediction(price_service.regressor, subset)
    else:
        fixed = rounded_prediction(price_service.regressor, encode_frame(subset, price_service.encoder))
    summary["transfer"] = {
        "data_source": price_service.data_source, "districts": int(subset.district.nunique()),
        "frozen_model": regression_metrics(subset.avg_price, fixed),
        "previous_month": regression_metrics(subset.avg_price, subset.lag_1_price),
    }
    test.loc[supported, "frozen_prediction"] = fixed
    test["date"] = test.date.dt.strftime("%Y-%m")
    return summary, test[["district", "date", "count", "avg_price", "lag_1_price", "prediction",
                          "gradient_boosting", "frozen_prediction"]].to_dict("records")
