from app.schemas.recommendation import PersonalizedRecommendRequest, RoomFeatureItem
from app.services.recommendation_service import RecommendationService


def room(key, district, price, area=25):
    return RoomFeatureItem(room_id=key, title=key, district=district, price=price,
                           area=area, amenities=['Wifi'])


def service():
    # Live snapshots must not depend on loaded synthetic artifacts.
    return RecommendationService.__new__(RecommendationService)


def test_empty_snapshot_does_not_use_artifacts():
    result = service().get_personalized_recommendations(PersonalizedRecommendRequest(
        user_id='guest', candidate_rooms=[]))
    assert result.recommended_room_ids == []


def test_cold_start_uses_only_live_rooms_and_truthful_reason():
    result = service().get_personalized_recommendations(PersonalizedRecommendRequest(
        user_id='guest', candidate_rooms=[room('uuid-a', 'A', 3000000)]))
    assert result.strategy == 'cold_start_available'
    assert result.recommended_room_ids == ['uuid-a']
    assert result.items[0].score == 0


def test_favorites_change_ranking_without_recommending_favorite_or_reference():
    candidates = [room('a', 'A', 3000000), room('b', 'B', 7000000, 40)]
    for district, price, area, expected in [('A', 3000000, 25, 'a'), ('B', 7000000, 40, 'b')]:
        result = service().get_personalized_recommendations(PersonalizedRecommendRequest(
            user_id='user-uuid', candidate_rooms=candidates,
            reference_rooms=[room('saved', district, price, area)], favorite_room_ids=['saved']))
        assert result.strategy == 'content_based'
        assert result.recommended_room_ids[0] == expected
        assert 'saved' not in result.recommended_room_ids
        assert result.items[0].reason


def test_filters_and_favorites_are_not_silently_relaxed():
    rooms = [room('a', 'A', 3000000), room('b', 'B', 7000000)]
    result = service().get_personalized_recommendations(PersonalizedRecommendRequest(
        user_id='user', candidate_rooms=rooms, preferred_max_price=2000000))
    assert result.recommended_room_ids == []
    result = service().get_personalized_recommendations(PersonalizedRecommendRequest(
        user_id='user', candidate_rooms=rooms, favorite_room_ids=['a', 'b']))
    assert result.recommended_room_ids == []


def test_opposite_search_preferences_reorder_identical_inventory_without_hiding_other_rooms():
    for preferred in ["A", "B"]:
        candidates = [room("a", "A", 2500000), room("b", "B", 5000000)]
        for item in candidates:
            item.search_matches = ["khu vực", "mức giá"] if item.district == preferred else []
        response = service().get_personalized_recommendations(PersonalizedRecommendRequest(
            user_id=preferred, candidate_rooms=candidates))
        assert response.strategy == "recent_search"
        assert len(response.items) == 2
        assert response.items[0].district == preferred
        assert "khu vực" in response.items[0].reason


def test_relative_price_and_area_do_not_change_when_an_unrelated_room_is_added():
    saved = room("saved", "A", 3_000_000, 25)
    near = room("near", "A", 3_100_000, 24)
    near.amenities = ["Ban công"]
    far = room("far", "A", 7_000_000, 60)
    results = []
    for pool in [[far, near], [far, near, room("luxury", "B", 90_000_000, 300)]]:
        response = service().get_personalized_recommendations(PersonalizedRecommendRequest(
            user_id="renter", candidate_rooms=pool, reference_rooms=[saved], favorite_room_ids=["saved"]))
        assert response.recommended_room_ids[0] == "near"
        results.append(response.items[0].score)
    assert results[0] == results[1]


def test_same_budget_and_size_still_use_amenities_to_rank():
    saved = room("saved", "A", 3_000_000)
    other = room("other", "A", 3_000_000)
    other.amenities = ["Thang máy"]
    result = service().get_personalized_recommendations(PersonalizedRecommendRequest(
        user_id="renter", candidate_rooms=[other, room("same", "A", 3_000_000)],
        reference_rooms=[saved], favorite_room_ids=["saved"]))
    assert result.recommended_room_ids == ["same", "other"]
    assert result.items[0].match_factors["common_amenities"] == ["Wifi"]
