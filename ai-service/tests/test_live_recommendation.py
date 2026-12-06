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
