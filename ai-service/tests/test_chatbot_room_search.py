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
    "phòng gò vấp",
    "phong tro go vap",
    "Trọ GV",
    "Nhà trọ ở quận Gò Vấp?",
    "Gò Vấp phòng trọ",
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


@pytest.mark.parametrize("message,expected", [
    ("phòng Q. 07", ["other-cheaper"]),
    ("phòng gò vấp dưới 2,5 triệu", ["go-vap-cheapest"]),
    ("phòng Gò Vấp diện tích từ 25m²", ["go-vap-middle", "go-vap-expensive"]),
    ("Cho mình xem phòng rộng 18 m² - 26 m² ở Gò Vấp nhé", ["go-vap-cheapest", "go-vap-middle"]),
    ("Cho em xem phòng dưới 2,5 triệu ở Gò Vấp", ["go-vap-cheapest"]),
    ("phòng Gò Vấp có máy lạnh", ["go-vap-middle"]),
    ("phòng ở Gò Vấp dưới 1 triệu", []),
])
def test_short_room_queries_apply_all_filters(message, expected):
    candidates = rooms()
    candidates[3]["amenities"] = ["Điều hòa nhiệt độ"]
    result = ChatbotService().respond(ChatbotRequest(
        session_id="short", message=message, candidate_rooms=candidates,
    ))
    assert result.intent == "search_new_room"
    assert [r["room_id"] for r in result.suggested_rooms] == expected
    if not expected:
        assert "Gò Vấp" in result.reply


def test_short_search_keeps_district_and_budget_when_adding_an_amenity():
    service = ChatbotService()
    candidates = rooms()
    for room in candidates:
        room["amenities"] = ["Máy lạnh"]

    def ask(message):
        return service.respond(ChatbotRequest(session_id="short", message=message, candidate_rooms=candidates))

    ask("Giá điện ở Quận 7 thế nào?")
    assert ask("phòng gò vấp").intent == "search_new_room"
    assert ask("dưới 2,5 triệu").entities["district"] == "Gò Vấp"
    result = ask("có máy lạnh")
    assert result.intent == "search_new_room"
    assert result.entities["amenities"] == ["máy lạnh"]
    assert result.entities["max_price"] == 2_500_000
    assert [r["room_id"] for r in result.suggested_rooms] == ["go-vap-cheapest"]


def test_chat_excludes_cooling_aliases_and_keeps_budget_on_followup():
    service = ChatbotService()
    candidates = rooms()
    candidates[0]["amenities"] = ["Máy lạnh"]
    candidates[2]["amenities"] = ["Wifi tốc độ cao", "Điều hòa nhiệt độ"]

    def ask(message):
        return service.respond(ChatbotRequest(session_id="negative", message=message, candidate_rooms=candidates))

    assert [r["room_id"] for r in ask("phòng k có máy lạnh").suggested_rooms] == [
        "other-cheaper", "go-vap-middle"
    ]
    ask("phòng Gò Vấp dưới 4 triệu")
    result = ask("không có điều hòa")
    assert result.entities["max_price"] == 4_000_000
    assert [r["room_id"] for r in result.suggested_rooms] == ["go-vap-middle"]
    assert [r["room_id"] for r in ask("có máy lạnh").suggested_rooms] == ["go-vap-cheapest"]


def test_decimal_budget_includes_exact_price_and_excludes_more_expensive_rooms():
    candidates = rooms()
    candidates[2]["price"] = 2_500_000
    candidates[3]["price"] = 2_500_001
    result = ChatbotService().respond(ChatbotRequest(
        session_id="decimal", message="Phòng giá 2,5 triệu", candidate_rooms=candidates,
    ))
    assert result.intent == "search_new_room"
    assert result.entities["max_price"] == 2_500_000
    assert [room["price"] for room in result.suggested_rooms] == [1_000_000, 2_500_000]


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
    ("Giá thuê phòng Quận 7 bao nhiêu?", "ask_price_fee"),
    ("Phòng Gò Vấp giá điện thế nào?", "ask_electricity"),
    ("Tiền nước phòng Gò Vấp tính sao?", "ask_water"),
    ("Phòng Gò Vấp đặt cọc bao nhiêu?", "ask_price_fee"),
    ("Địa chỉ phòng Gò Vấp ở đâu?", "ask_location"),
    ("Phòng này ở Gò Vấp có máy lạnh không?", "ask_amenities"),
    ("Phòng có ban công không?", "ask_amenities"),
    ("Phòng này ở Gò Vấp có cho nuôi mèo không?", "ask_pet_policy"),
    ("Phòng này có được nấu ăn không?","ask_amenities"),
    ("Phòng này có cho nuôi mèo không?","ask_pet_policy"),
])
def test_room_search_does_not_swallow_questions_about_a_room(message,intent):
    assert ChatbotService().classify_intent(message)[0]==intent


def test_short_search_optional_followup_and_distinct_listing_question():
    bot = ChatbotService()
    candidates = rooms()
    candidates[0]["amenities"] = ["Điều hòa nhiệt độ"]
    candidates[1]["amenities"] = ["Wifi tốc độ cao"]
    candidates[2]["amenities"] = ["Làm lạnh"]
    candidates[2]["amenity_aliases"] = ["Điều hòa nhiệt độ"]

    def ask(message):
        return bot.respond(ChatbotRequest(session_id="op", message=message, candidate_rooms=candidates))

    assert len(ask("phòng có máy lạnh").suggested_rooms) == 2
    optional = ask("không cần máy lạnh")
    assert optional.entities["amenities"] == [] and optional.entities["excluded_amenities"] == []
    assert "4 phòng" in optional.reply and len(optional.suggested_rooms) == 3
    assert len(ask("phòng Gò Vấp hoặc Quận 7 có máy lạnh hoặc wifi").suggested_rooms) == 3
    assert len(ask("còn Quận 7 thì sao?").suggested_rooms) == 1
    assert ask("phòng này có máy lạnh không?").intent == "ask_amenities"


def test_followups_accumulate_and_only_remove_the_named_constraint():
    bot = ChatbotService()
    candidates = rooms()
    candidates[0]["amenities"] = ["Máy lạnh", "Wifi"]
    candidates[2]["amenities"] = ["Wifi"]

    def search(message):
        result = bot.respond(ChatbotRequest(session_id="terms", message=message, candidate_rooms=candidates))
        return [room["room_id"] for room in result.suggested_rooms]

    assert search("phòng Gò Vấp có wifi") == ["go-vap-cheapest", "go-vap-expensive"]
    assert search("có máy lạnh") == ["go-vap-expensive"]
    assert search("k cần máy lạnh") == ["go-vap-cheapest", "go-vap-expensive"]


@pytest.mark.parametrize("message", [
    "Cho mình xem phòng ở Gò Vấp lúc 3 giờ",
    "Hẹn xem phòng 20m2 ở Gò Vấp",
    "Cho tôi xem phòng này",
    "Cho em qua xem phòng Quận 7",
])
def test_viewing_appointments_are_not_catalog_searches(message):
    assert ChatbotService().classify_intent(message)[0] == "ask_contact_contract"


@pytest.fixture
def search_session():
    bot = ChatbotService()
    candidates = [
        dict(room_id=str(i), title=f"Phòng {i}", district="Quận 7", price=2_000_000 + i * 200_000,
             area=20+i, amenities=["Cửa sổ"] if i % 2 else ["Ban công", "Máy lạnh"])
        for i in range(7)
    ] + [rooms()[2]]

    def ask(message, session="a", current=None):
        result = bot.respond(ChatbotRequest(session_id=session, message=message,
                                            candidate_rooms=candidates if current is None else current))
        assert result.intent == "search_new_room"
        return [item["room_id"] for item in result.suggested_rooms]
    return ask


def test_search_without_a_room_noun_accepts_combined_criteria(search_session):
    assert search_session("Q7 - 3tr 25 m²") == ["5"]
    assert search_session("Dưới 3tr và từ 24 m²") == ["4", "5"]
    assert search_session("Quận 7 dưới 3.000.000 có máy lạnh", session="b") == ["0", "2", "4"]


def test_more_rooms_pages_within_filters_and_keeps_sessions_separate(search_session):
    ask = search_session
    assert ask("Tìm phòng Q7 dưới 3 triệu") == ["0", "1", "2"]
    assert ask("Còn phòng nào khác không?") == ["3", "4", "5"]
    assert ask("Tìm phòng Q7 dưới 3 triệu", session="b") == ["0", "1", "2"]
    assert ask("Xem thêm") == []
    assert ask("Thêm máy lạnh và ban công") == ["0", "2", "4"]
    assert ask("Bỏ giới hạn giá") == ["0", "2", "4"]
    assert ask("Phòng khác") == ["6"]


def test_more_rooms_uses_fresh_inventory_not_cached_cards(search_session):
    assert search_session("Phòng Q7 dưới 3 triệu") == ["0", "1", "2"]
    assert search_session("Xem thêm", current=[]) == []


def test_relaxing_a_single_filter_preserves_the_other_criteria(search_session):
    assert search_session("Tìm phòng Q7 có máy lạnh từ 22m²") == ["2", "4", "6"]
    assert search_session("bỏ yêu cầu máy lạnh") == ["2", "3", "4"]
    assert search_session("thêm cửa sổ") == ["3", "5"]
    assert search_session("không giới hạn diện tích") == ["1", "3", "5"]


def test_search_never_treats_a_window_as_a_balcony(search_session):
    assert search_session("Tìm phòng Q7 có ban công") == ["0", "2", "4"]
    assert search_session("Tìm phòng Q7 có cửa sổ") == ["1", "3", "5"]


def test_new_budget_drops_a_conflicting_old_limit_but_keeps_district(search_session):
    assert search_session("Tìm phòng Q7 dưới 2tr2") == ["0", "1"]
    assert search_session("Từ 3 triệu trở lên") == ["5", "6"]
    assert search_session("Dưới 2tr4 thôi") == ["0", "1", "2"]
    assert search_session("Quận nào cũng được") == ["go-vap-cheapest", "0", "1"]


def test_cheaper_never_repeats_a_room_at_the_previous_minimum(search_session):
    assert search_session("Phòng Q7 từ 2 triệu") == ["0", "1", "2"]
    assert search_session("Có phòng nào rẻ hơn không?") == []
    assert search_session("Xem thêm") == []
    assert search_session("Từ 3 triệu") == ["5", "6"]


def test_more_button_and_topic_changes():
    bot = ChatbotService()
    def ask(message):
        return bot.respond(ChatbotRequest(session_id="choices", message=message, candidate_rooms=rooms()))

    response = ask("Tìm phòng dưới 5 triệu")
    assert "Xem thêm phòng" in response.follow_up_questions
    last = ask("Xem thêm phòng")
    assert [r["room_id"] for r in last.suggested_rooms] == ["go-vap-expensive"]
    assert "Xem thêm phòng" not in last.follow_up_questions
    assert ask("Hẹn xem phòng khác lúc 3 giờ").intent == "ask_contact_contract"
    ask("Tìm phòng Quận 7")
    assert ask("Phòng này có ban công không?").intent == "ask_amenities"
