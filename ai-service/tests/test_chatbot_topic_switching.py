from datetime import date

import pytest

from app.schemas.chatbot import ChatbotRequest
from app.services.chatbot_service import ChatbotService


ROOMS = [
    {"room_id": "bt-higher", "title": "Phòng Bình Thạnh rộng", "district": "Bình Thạnh", "price": 4000000, "area": 30},
    {"room_id": "q7-lower", "title": "Phòng Quận 7", "district": "Quận 7", "price": 1000000, "area": 20},
    {"room_id": "bt-lowest", "title": "Phòng Bình Thạnh tiết kiệm", "district": "Bình Thạnh", "price": 2200000, "area": 18},
]


@pytest.fixture
def ask():
    service = ChatbotService(today=lambda: date(2026, 12, 7))

    def send(message):
        return service.respond(ChatbotRequest(session_id="switch-topics", message=message, candidate_rooms=ROOMS))

    return send


@pytest.mark.parametrize("previous", ["Giá điện Quận 7 thế nào?", "Giá nước Bình Thạnh thế nào?", "Tiền điện nước tính thế nào?"])
@pytest.mark.parametrize("message", ["trọ rẻ nhất ở bình thạnh", "tro re nhat o binh thanh", "Tìm trọ rẻ nhất Bình Thạnh", "Nhà trọ giá thấp nhất ở Bình Thạnh"])
def test_explicit_rental_search_replaces_previous_utility_topic(ask, previous, message):
    ask(previous)
    result = ask(message)
    assert result.intent == "search_new_room"
    assert [room["room_id"] for room in result.suggested_rooms] == ["bt-lowest"]
    assert result.entities["district"] == "Bình Thạnh"
    assert "2.200.000 đ/tháng" in result.reply
    assert "Biểu điện" not in result.reply
    assert result.sources == []


def test_search_after_electricity_keeps_new_filters_in_subsequent_followup(ask):
    ask("100 kWh, chủ nhà thu 3.500đ/số")
    ask("trọ rẻ nhất ở bình thạnh")
    result = ask("Dưới 3 triệu thôi")
    assert result.intent == "search_new_room"
    assert result.entities["district"] == "Bình Thạnh"
    assert [room["room_id"] for room in result.suggested_rooms] == ["bt-lowest"]
    result = ask("100 kWh thì sao?")
    assert result.intent == "ask_electricity"
    assert result.entities["unit_price"] is None


@pytest.mark.parametrize("message", ["Bình Thạnh", "Còn Bình Thạnh thì sao?", "Vậy ở Bình Thạnh thì tính thế nào?", "q.7?"])
def test_short_area_only_followup_still_continues_electricity_topic(ask, message):
    ask("Giá điện ở Quận 7 thế nào?")
    assert ask(message).intent == "ask_electricity"


def test_a_district_or_preposition_alone_does_not_make_an_unrelated_question_about_electricity(ask):
    ask("Giá điện Quận 7 thế nào?")
    result = ask("Bãi đỗ xe ở Bình Thạnh mở cửa lúc nào?")
    assert result.intent == "general_fallback"
    assert result.suggested_rooms == []
    assert result.sources == []


@pytest.mark.parametrize("message", ["Giá điện nhà trọ ở Bình Thạnh rẻ nhất là bao nhiêu?", "Hỗ trợ giá điện ở Bình Thạnh", "Giá điện phòng trọ ở Bình Thạnh"])
def test_utility_questions_with_room_words_are_not_mistaken_for_rental_search(ask, message):
    assert ask(message).intent == "ask_electricity"
