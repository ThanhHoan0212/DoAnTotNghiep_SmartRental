from datetime import date
import pytest
from app.schemas.chatbot import ChatbotRequest
from app.services.chatbot_service import ChatbotService


def rooms():
    return [
        {"room_id":"go-vap-expensive","title":"Phòng Gò Vấp rộng","district":"Gò Vấp","price":4600000,"area":30},
        {"room_id":"other-cheaper","title":"Phòng ở quận khác","district":"Quận 7","price":1000000,"area":20},
        {"room_id":"go-vap-cheapest","title":"Phòng Gò Vấp tiết kiệm","district":"Gò Vấp","price":1800000,"area":18},
        {"room_id":"go-vap-middle","title":"Phòng Gò Vấp cửa sổ","district":"Gò Vấp","price":3400000,"area":25},
    ]


@pytest.mark.parametrize("message", [
    "Hiện trong trang đang có phòng trọ nào rẻ ở Gò Vấp ?",
    "Hiện trên trang có phòng nào giá rẻ ở Gò Vấp không?",
    "Gò Vấp còn phòng trọ không?",
    "Có phòng trọ nào rẻ ở Gò Vấp?",
    "Ở Gò Vấp có nhà trọ nào rẻ không?",
    "Phòng trọ giá rẻ Gò Vấp",
    "Can phong tro o Go Vap",
    "Tìm giúp mình phòng trọ tại Gò Vấp",
    "Bên bạn còn phòng ở Gò Vấp không?",
])
def test_natural_availability_questions_return_the_lowest_actual_prices_in_the_requested_area(message):
    service=ChatbotService(today=lambda:date(2026,12,3))
    result=service.respond(ChatbotRequest(session_id="search",message=message,candidate_rooms=rooms()))
    assert result.intent=="search_new_room"
    assert [r["room_id"] for r in result.suggested_rooms]==["go-vap-cheapest","go-vap-middle","go-vap-expensive"]
    assert result.entities["district"]=="Gò Vấp"
    assert "1.800.000 đ" in result.reply and "Gò Vấp" in result.reply
    assert "Mình chưa xác định" not in result.reply


def test_cheapest_superlative_does_not_show_more_expensive_rooms():
    service=ChatbotService()
    result=service.respond(ChatbotRequest(session_id="one",message="Phòng trọ nào rẻ nhất ở Gò Vấp?",candidate_rooms=rooms()))
    assert result.intent=="search_new_room"
    assert [r["room_id"] for r in result.suggested_rooms]==["go-vap-cheapest"]


def test_search_followups_keep_area_apply_budget_and_honestly_report_no_cheaper_room():
    service=ChatbotService()
    def ask(message): return service.respond(ChatbotRequest(session_id="follow",message=message,candidate_rooms=rooms()))
    ask("Hiện trong trang đang có phòng trọ nào rẻ ở Gò Vấp?")
    result=ask("Dưới 3 triệu thôi")
    assert result.intent=="search_new_room"
    assert [r["room_id"] for r in result.suggested_rooms]==["go-vap-cheapest"]
    result=ask("Có phòng nào rẻ hơn nữa không?")
    assert result.intent=="search_new_room" and result.suggested_rooms==[]
    assert "rẻ hơn 1.800.000 đ/tháng tại Gò Vấp" in result.reply


@pytest.mark.parametrize("message,intent", [
    ("Giá điện phòng trọ ở Gò Vấp thế nào?","ask_electricity"),
    ("Giá thuê phòng Gò Vấp bao nhiêu?","ask_price_fee"),
    ("Phòng này có được nấu ăn không?","ask_amenities"),
    ("Phòng này có cho nuôi mèo không?","ask_pet_policy"),
])
def test_room_search_does_not_swallow_questions_about_a_room(message,intent):
    assert ChatbotService().classify_intent(message)[0]==intent
