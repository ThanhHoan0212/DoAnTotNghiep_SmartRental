from datetime import date
import pytest
from app.schemas.chatbot import ChatbotRequest
from app.services.chatbot_service import ChatbotService
from app.knowledge.utilities import tiered_cost


def bot(today=date(2026, 12, 3)):
    return ChatbotService(today=lambda: today)


def ask(service, message, **kwargs):
    return service.respond(ChatbotRequest(session_id=kwargs.pop("session_id", "test"), message=message, **kwargs))


@pytest.mark.parametrize("message", ["giá điện từng khu vực", "Xin chào, giá điện Quận 7 bao nhiêu?", "gia dien binh thanh", "150kwh", "100 số điện thì sao?"])
def test_electricity_questions_do_not_return_room_rent(message):
    result = ask(bot(), message)
    assert result.intent == "ask_electricity"
    assert "chưa gồm VAT" in result.reply or "Chưa cộng VAT" in result.reply
    assert result.sources and all(s.url.startswith("https://") for s in result.sources)
    assert "2.5 triệu" not in result.reply and "24/7" not in result.reply


@pytest.mark.parametrize("usage,total", [(0,0),(100,190100),(150,304550),(200,419000),(400,997800),(700,2034600),(701,2038444)])
def test_tiered_electricity_is_progressive_with_correct_boundaries(usage,total):
    cost, rows = tiered_cost(usage)
    assert cost == total
    assert sum(row["kwh"] for row in rows) == usage
    assert sum(row["amount"] for row in rows) == total


def test_explicit_flat_rate_is_not_presented_as_official_rate_and_carries_to_followup():
    service = bot()
    first = ask(service, "150 kWh, chủ nhà thu 3.500đ/số")
    assert first.entities["subtotal_vnd"] == 525000
    assert first.entities["calculation_basis"] == "user_provided_flat_rate"
    assert "không phải xác nhận đơn giá" in first.reply
    second = ask(service, "Còn 200 số thì sao?")
    assert second.entities["subtotal_vnd"] == 700000
    third = ask(service, "Tính 150 kWh theo EVN")
    assert third.entities["subtotal_vnd"] == 304550
    assert third.entities["calculation_basis"] == "illustrative_full_month_one_household"


def test_flat_price_shorthand_and_meter_index_difference():
    result = ask(bot(), "Điện chỉ số cũ 1200 mới 1350, giá điện 3,5k/số")
    assert result.entities["usage_kwh"] == 150
    assert result.entities["unit_price"] == 3500
    assert result.entities["subtotal_vnd"] == 525000


@pytest.mark.parametrize("message", ["Tính điện -100 kWh", "Điện chỉ số cũ 1350 mới 1200", "Điện dùng 2000000 kWh"])
def test_invalid_usage_produces_clarification_instead_of_amount(message):
    result = ask(bot(), message)
    assert not result.entities
    assert any(word in result.reply for word in ["âm", "nhỏ hơn", "quá lớn"])


def test_district_followup_and_reset_do_not_invent_regional_tariffs():
    service = bot()
    ask(service, "Giá điện Bình Thạnh?")
    result = ask(service, "Còn Quận 7 thì sao?")
    assert result.intent == "ask_electricity" and result.entities["district"] == "Quận 7"
    assert "không chia mức riêng" in result.reply
    result = ask(service, "Còn 100 số?", session_id="new-session")
    assert result.entities["unit_price"] is None


def test_year_is_not_a_price_and_private_flat_rate_does_not_transfer_between_districts():
    assert ask(bot(), "Giá điện 2026").entities["unit_price"] is None
    service = bot()
    ask(service, "Bình Thạnh, 100 kWh, chủ nhà thu 3.500đ/số")
    result = ask(service, "Còn Quận 7 dùng 100 kWh?")
    assert result.entities["unit_price"] is None
    assert result.entities["calculation_basis"] == "illustrative_full_month_one_household"


def test_stale_tariffs_and_historical_bills_are_not_called_current():
    result = ask(bot(date(2027, 2, 1)), "Tính 150 kWh theo EVN")
    assert result.entities["reference_fresh"] is False
    assert "subtotal_vnd" not in result.entities
    assert "chưa xác nhận đây là giá hiện hành" in result.reply
    historical = ask(bot(), "Tiền điện 150 kWh tháng 10/2026")
    assert "subtotal_vnd" not in historical.entities
    assert "không dùng bảng mới" in historical.reply


def test_water_amount_requires_user_rate_and_does_not_invent_city_prices():
    result = ask(bot(), "10 m³ nước 15.000đ/m³")
    assert result.intent == "ask_water" and "150.000 đ" in result.reply
    assert "không tự đưa một đơn giá chung" in result.reply


def test_combined_electricity_water_keeps_units_separate():
    result = ask(bot(), "Tiền điện nước: 150 kWh, 3.500đ/số; nước 10 m³, đơn giá 15k/m3")
    assert result.intent == "ask_utility_fees"
    assert "525.000 đ" in result.reply and "150.000 đ" in result.reply
    assert result.entities["unit_price"] == 3500


def test_uuid_room_facts_and_unknown_pets_are_honest():
    room_id = "b0000000-0000-0000-0000-000000000045"
    context = {"room_id": room_id, "room": {"room_id": room_id,"title":"Phòng A","district":"Quận 7","price":4200000,"area":25,
               "address":"Địa chỉ của tin A", "amenities":["Máy lạnh"]}}
    assert "4.200.000 đ" in ask(bot(), "Giá thuê phòng này?", context=context).reply
    pet = ask(bot(), "Phòng này cho nuôi mèo không?", context=context)
    assert "chưa ghi rõ" in pet.reply and "KHÔNG CHO PHÉP" not in pet.reply
    electricity = ask(bot(), "Giá điện phòng này?", context=context)
    assert "chưa có đơn giá điện riêng" in electricity.reply
    location = ask(bot(), "Địa chỉ phòng này?", context=context)
    assert "Địa chỉ của tin A" in location.reply and "an ninh" not in location.reply


def test_search_uses_only_current_candidates_and_does_not_fallback_to_unmatched_rooms():
    candidate = {"room_id":"uuid-live", "title":"Phòng đang trống", "district":"Quận 7", "price":3500000,"area":25,"amenities":["Ban công thoáng mát"]}
    result = ask(bot(), "Tìm phòng Quận 7 dưới 4 triệu có ban công", candidate_rooms=[candidate])
    assert [r["room_id"] for r in result.suggested_rooms] == ["uuid-live"]
    for candidates in [[],None,[dict(candidate,price=6000000)]]:
        result = ask(bot(), "Tìm phòng Quận 7 dưới 4 triệu", candidate_rooms=candidates)
        assert result.suggested_rooms == []


def test_rental_contract_answer_matches_live_workflow():
    result = ask(bot(), "Quá hạn ký hợp đồng đã cọc thì sao?")
    for text in ["24 giờ", "72 giờ", "05", "chưa có nghĩa tiền đã được chuyển", "không phải chữ ký số thật"]:
        assert text in result.reply


def test_room_change_discards_previous_rooms_flat_rate():
    service=bot()
    ask(service,"100 kWh, chủ nhà thu 4.000đ/số",context={"room_id":"room-a"})
    next_room=ask(service,"100 kWh thì sao?",context={"room_id":"room-b"})
    assert next_room.entities["unit_price"] is None


def test_empty_message_is_rejected_and_history_keeps_only_bounded_recent_messages():
    with pytest.raises(ValueError): ChatbotRequest(session_id="test",message="   ")
    service=bot()
    for _ in range(15): ask(service,"xin chào")
    assert len(service.session_manager.get_history("test"))==20
