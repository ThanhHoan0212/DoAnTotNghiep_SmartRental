import pytest
from app.schemas.fraud import FraudCheckRequest, ListingSyncItem
from app.services.fraud_service import FraudDetectionService


def service():
    instance = FraudDetectionService(load_artifacts=False)
    instance.district_stats = {"Quận 7": {
        "median_price_per_m2": 200000., "mean_price_per_m2": 210000.,
        "std_price_per_m2": 40000., "q1_price_per_m2": 150000., "q3_price_per_m2": 250000.,
        "sample_count": 30,
    }}
    return instance


def request(**changes):
    return FraudCheckRequest(**({"title": "Phòng trọ có cửa sổ", "description": "Phòng thoáng mát, đến xem trực tiếp.",
                                "price": 4000000, "area": 25, "district": "Quận 7",
                                "address": "Địa chỉ được cung cấp", "image_urls": ["https://example.com/photo.jpg"]} | changes))


def test_price_comparison_uses_median_and_same_area_with_correct_units():
    result = service().check_listing(request())
    price = result.details["price_analysis"]
    assert result.details["analysis_version"] == 3
    assert price["price_per_m2"] == 160000
    assert price["district_expected_avg_price"] == 5000000
    assert price["reference_price_range"] == [3750000, 6250000]
    assert price["difference_amount"] == -1000000
    assert price["difference_percent"] == -20
    assert price["reference_source"] == "synthetic"
    assert price["reference_sample_count"] == 30
    assert price["reference_as_of"] is None


def test_no_known_district_has_no_invented_market_price_or_safe_price_claim():
    result = service().check_listing(request(district="Khu vực chưa có dữ liệu"))
    price = result.details["price_analysis"]
    assert price["reference_available"] is False
    assert price["reference_source"] == "unavailable"
    assert "district_expected_avg_price" not in price
    assert "difference_percent" not in price
    assert any("Chưa có dữ liệu" in r for r in result.reasons)


def test_missing_duplicate_model_is_distinct_from_zero_similarity():
    details = service().check_listing(request()).details
    assert details["duplicate_analysis"]["checked"] is False
    assert details["duplicate_analysis"]["max_similarity"] is None


def test_keyword_evidence_explains_severity_floor_and_quality_is_not_verification():
    result = service().check_listing(request(description="Chuyển khoản cọc trước qua Zalo để giữ phòng gấp"))
    assert result.details["keyword_analysis"]["matched_rules"]
    assert result.details["score_breakdown"]["severity_floor_applied"] is True
    assert result.fraud_score >= .72
    quality = result.details["listing_quality"]
    assert quality["image_count"] == 1 and quality["address_provided"] is True
    assert quality["images_verified"] is False and quality["address_verified"] is False


def test_missing_listing_facts_produce_concrete_manual_review_actions():
    details = service().check_listing(request(description="", address=None, image_urls=[])).details
    actions = " ".join(details["recommended_actions"])
    assert "mô tả" in actions and "ảnh phòng" in actions and "địa chỉ" in actions


def test_above_reference_price_has_positive_difference():
    price = service().check_listing(request(price=6000000)).details["price_analysis"]
    assert price["difference_amount"] == 1000000
    assert price["difference_percent"] == 20


@pytest.mark.parametrize("ratio,score,points", [(.81, 0, 0), (.8, .25, .11), (.66, .25, .11),
    (.65, .55, .35), (.46, .55, .35), (.45, .85, .72), (1.19, 0, 0),
    (1.2, .25, .11), (1.5, .55, .35), (2.5, .85, .72)])
def test_price_bands_and_single_signal_floor(ratio, score, points):
    result = service().check_listing(request(price=5000000 * ratio))
    assert result.details["price_analysis"]["price_anomaly_score"] == score
    assert result.fraud_score == points


@pytest.mark.parametrize("description", ["Tiền cọc 1 tháng, liên hệ Zalo để xem phòng.",
    "Không yêu cầu cọc trước qua Zalo.", "Không cần chuyển khoản tiền cọc trước."])
def test_normal_deposit_or_negation_does_not_trigger_deposit_warning(description):
    result = service().check_listing(request(price=5000000, description=description))
    assert result.details["keyword_analysis"]["matched_rules"] == []
    assert result.details["keyword_score"] == 0


def test_positive_requirement_after_negation_is_still_detected():
    result = service().check_listing(request(description="Không yêu cầu cọc trước. Nhưng cần cọc online để giữ phòng."))
    assert result.details["keyword_score"] == .85


def test_duplicate_alone_requests_review_without_claiming_high_risk():
    from sklearn.feature_extraction.text import TfidfVectorizer
    instance = service()
    req = request(price=5000000)
    instance.corpus_listings = [{"room_id": 1, "title": req.title, "description": req.description}]
    instance.tfidf_vectorizer = TfidfVectorizer()
    instance.corpus_tfidf_matrix = instance.tfidf_vectorizer.fit_transform([f"{req.title} {req.description}"])
    result = instance.check_listing(req)
    assert result.risk_level.value == "MEDIUM"
    assert result.fraud_score == .35
    assert not any("giả mạo" in reason for reason in result.reasons)


def test_public_references_survive_a_cold_start_and_exclude_the_current_uuid():
    original = "11111111-0000-4000-8000-000000000000"
    current = "22222222-0000-4000-8000-000000000000"
    listing = {"title": "Nhà cạnh đường hoa lan xanh", "description": "Sân thượng nhìn ra vườn dừa."}
    refs = [dict(listing, room_id=key) for key in (current, original)]
    result = service().check_listing(request(**listing, room_id=current, reference_listings=refs))
    evidence = result.details["duplicate_analysis"]
    assert evidence["reference_source"] == "observed"
    assert evidence["corpus_count"] == 1
    assert evidence["matched_listing_id"] == original
    assert evidence["max_similarity"] == 1
    assert evidence["duplicate_score"] > 0 and result.is_fraud


def test_current_snapshot_takes_precedence_over_cached_or_hidden_listings():
    instance = service()
    req = request(room_id="22222222-0000-4000-8000-000000000000")
    ref = ListingSyncItem.model_validate(req.model_dump())
    assert instance.sync_listing(ref) == 1
    assert instance.sync_listing(ref.model_copy(update={"title": "Đã sửa"})) == 1
    assert instance.corpus_listings[0]["title"] == "Đã sửa"
    for refs in ([], [ref]):
        details = instance.check_listing(request(room_id=req.room_id, reference_listings=refs)).details
        assert details["duplicate_analysis"]["corpus_count"] == 0
        assert details["duplicate_analysis"]["matched_listing_id"] is None


@pytest.mark.parametrize("price,description", [(4000000, "Phòng có cửa sổ"), (3000000, "Phòng đẹp"),
    (4000000, "Cọc trước qua Zalo")])
def test_visible_score_reconciles_with_contributions_and_adjustment(price, description):
    result = service().check_listing(request(price=price, description=description))
    score = result.details["score_breakdown"]
    assert score["weighted_score"] * 100 + score["adjustment_points"] == pytest.approx(result.fraud_score * 100, abs=.01)
