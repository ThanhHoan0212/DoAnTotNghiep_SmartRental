"""Small offline fixtures. No Kaggle download, app server or database needed."""
from zipfile import ZipFile

import pandas as pd
import pytest

from app.ml.external_data import connected_groups, district, load_history, monthly_rent, read_source
from app.ml.external_tasks import evaluate_duplicates, metrics_at_5, monthly_features
from app.ml.search_benchmark import AC, WIFI, Intent, mismatches, scenarios, title_fields
from app.ml.external_data import Room
from app.schemas.chatbot import ChatbotRoom
from app.schemas.nlp import ParsedFilters


def test_archives_are_versioned_and_checked_before_use(tmp_path):
    with pytest.raises(FileNotFoundError, match="--download"):
        read_source(tmp_path, "rooms", False)
    with ZipFile(tmp_path / "rooms-v207.zip", "w") as archive:
        archive.writestr("nhatot_data.json", "[]")
    with pytest.raises(ValueError, match="SHA-256"):
        read_source(tmp_path, "rooms", False)


def test_same_seller_or_content_cannot_cross_splits():
    groups = connected_groups([("A", "first", ""), ("B", "second", "copied"),
                               ("A", "third", "copied"), ("", "fourth", ""), ("", "A", "")])
    assert groups == [0, 0, 0, 3, 4]


def test_vietnamese_rent_and_district_normalization():
    assert monthly_rent("2,5 triệu/tháng") == 2_500_000
    assert monthly_rent("900000 đ/tháng") == 900_000
    assert monthly_rent("120000 đ/ngày") is None
    assert district("P.10, Quận Gò Vấp, TP.HCM") == "Gò Vấp"
    assert district("Q.07, TP.HCM") == "Quận 7"
    assert district("Phường 1, 123 đường mẫu, TP.HCM") == ""


def test_history_uses_first_observation_and_filters_incomplete_month():
    raw = """title,address,published,price,acreage
A,"Q.7, HCM",06/04/2022,3,25
A,"Q.7, HCM",02/03/2022,2.5,25
B,"Q.7, HCM",01/08/2022,4.5,25
C,"P.3, HCM",01/07/2022,3,25
"""
    frame, stats = load_history(raw.encode("utf-8"))
    assert stats == {"input": 4, "excluded": 3, "retained": 1}
    assert frame.avg_price.tolist() == [2_500_000]
    assert frame.date.dt.month.tolist() == [3]


def test_questions_are_labeled_before_parsing_and_disjoint():
    dev = [q for _, q, _ in scenarios("dev")]
    test = [q for _, q, _ in scenarios("test")]
    assert len(dev) == len(set(dev)) == 1920
    assert len(test) == len(set(test)) == 2880
    assert set(dev).isdisjoint(test)
    with pytest.raises(ValueError):
        list(scenarios("unknown"))


def test_gold_checks_exclusions_and_inclusive_bounds():
    gold = Intent(("Quận 1",), high=2_000_000, small=20, required=(WIFI,), excluded=(AC,))
    room = ChatbotRoom(room_id="1", title="Tin", price=2_000_000, area=20,
                       district="Quận 1", amenities=[WIFI])
    assert gold.accepts(room)
    assert not gold.accepts(room.model_copy(update={"amenities": [WIFI, AC]}))
    parsed = ParsedFilters(districts=["Quận 1"], max_price=2_000_000, min_area=20, amenities=[WIFI, AC])
    assert mismatches(gold, parsed) == ["amenities"]


def test_top_five_requires_unique_ids_and_accounts_for_empty_sets():
    assert metrics_at_5(list("abcde"), {"a", "b"}) == {"precision": .4, "hit": 1, "ndcg": 1}
    assert metrics_at_5(list("abcde"), {"c"})["ndcg"] == pytest.approx(.5)
    assert metrics_at_5(list("abcde"), set()) == {"precision": 0, "hit": 0, "ndcg": 0}
    with pytest.raises(ValueError):
        metrics_at_5(list("aabcd"), {"a"})


def test_price_lags_do_not_cross_gaps_districts_or_look_ahead():
    data = pd.DataFrame({"district": ["Quận 1"] * 7 + ["Quận 3"],
                         "date": pd.date_range("2021-10", periods=8, freq="MS"),
                         "avg_price": [10, 12, 15, 100, 50, 75, 30, 19],
                         "count": [5, 5, 5, 4, 5, 5, 5, 5]})
    features = monthly_features(data)
    assert features.lag_1_price.tolist() == [12, 75]
    assert features.lag_change_rate.tolist() == pytest.approx([.2, .5])
    data.loc[6, "avg_price"] = 90
    assert monthly_features(data).lag_1_price.tolist() == [12, 75]


def test_reposts_are_scored_in_pairs_without_exporting_listing_text():
    words = ["phòng trọ đại học", "phòng trọ đại học", "ban công", "cửa sổ", "nhà kho", "yên tĩnh"]
    rooms = [Room(str(i), "Quận 1", 3_000_000, 20, "Tin thử", (word + " ") * 25, "")
             for i, word in enumerate(words)]
    result, records = evaluate_duplicates(rooms)
    assert result["unique_pairs"] == 1
    assert [row["copy_present"] for row in records] == [1, 0]
    assert "phòng trọ" not in str(records)


def test_title_measurement_does_not_count_ranges_or_missing_values_as_single_numbers():
    from app.services.nlp_service import NlpQueryParserService
    rooms = [Room(str(i), "Gò Vấp", 2_500_000, 20, title, "", "")
             for i, title in enumerate(["Phòng Gò Vấp 2,5tr 20m²", "Phòng 2-3 triệu 25m2", "Phòng mới"])]
    result = title_fields(rooms, NlpQueryParserService())
    assert result["title_numbers"]["price"] == {"predicted": 1, "correct": 1, "ranges": 1}
    assert result["title_numbers"]["area"] == {"predicted": 2, "correct": 1, "ranges": 0}
    assert result["title_location"]["explicit_correct"] == 1
    assert result["title_location"]["n"] == 3
