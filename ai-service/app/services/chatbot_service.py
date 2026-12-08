import re
import time
from collections import OrderedDict
from datetime import datetime
from zoneinfo import ZoneInfo
from typing import Dict, List, Tuple

from app.schemas.chatbot import ChatbotContext, ChatbotRequest, ChatbotResponse, ChatMessage
from app.services.nlp_service import nlp_service, remove_accents, AMENITY_RULES, DISTRICT_ALIASES
from app.knowledge.utilities import electricity_reply, water_reply, money


def norm(text):
    return re.sub(r"\s+", " ", remove_accents(text.lower())).strip()


def is_room_search(text):
    room = r"(?:phong(?:\s+tro)?|nha\s+tro|can\s+ho|studio|(?<!ho )tro)\b"
    request = r"\b(?:tim|kiem|goi y|gioi thieu|de xuat|can|muon thue)\s+(?:(?:giup|cho|minh|toi|mot|vai|nhung)\s+){0,4}" + room
    availability = r"\b(?:co|con)\s+(?:(?:nhung|cac|mot|vai)\s+){0,2}" + room + r"(?:\s+(?:nao|gi|re|gia|trong|cho thue|o|tai|khong)\b|\s*[?!]|$)"
    if re.search(request, text) or re.search(availability, text) or re.search(r"\bthue\s+" + room + r".*\d+", text):
        return True
    # A utility question may mention a cheap room without requesting a room search.
    utility_question = re.search(r"\b(?:dien|nuoc|kwh|m3|m³|cong to)\b", text)
    return bool(not utility_question and re.search(r"\b" + room, text)
                and re.search(r"\bre(?:\s+nhat)?\b|gia thap nhat|con trong|dang cho thue", text)
                and nlp_service._extract_district(text))


_AREA_FOLLOWUP = re.compile(
    r"(?:(?:con|the|vay|o|tai|voi|khu vuc|quan)\s+)*"
    r"(?:" + "|".join(re.escape(alias) for alias in sorted(
        {norm(alias) for alias in DISTRICT_ALIASES}, key=len, reverse=True)) + r")"
    r"(?:\s+(?:thi sao|thi tinh the nao|tinh the nao|the nao|sao|nua|a|nhi))*[?!.]*"
)


def is_utility_followup(text):
    # Match a short area-only question, not any sentence containing "ở" or "còn".
    return bool(_AREA_FOLLOWUP.fullmatch(text) or re.search(
        r"\d.*\b(?:kwh|so|chu|m3|m³|khoi)\b|\b(?:cong to|ke khai|dinh muc)\b", text))


class SessionManager:
    def __init__(self, max_history_per_session=20, max_sessions=1000, ttl_seconds=7200):
        self.sessions = OrderedDict()
        self.max_history = max_history_per_session
        self.max_sessions = max_sessions
        self.ttl = ttl_seconds

    def _session(self, key):
        now = time.monotonic()
        for old in list(self.sessions):
            if now - self.sessions[old]["touched"] > self.ttl:
                del self.sessions[old]
        if key not in self.sessions:
            while len(self.sessions) >= self.max_sessions:
                self.sessions.popitem(last=False)
            self.sessions[key] = {"messages": [], "state": {}, "touched": now}
        self.sessions[key]["touched"] = now
        self.sessions.move_to_end(key)
        return self.sessions[key]

    def add_message(self, session_id, role, content):
        session = self._session(session_id)
        session["messages"].append(ChatMessage(role=role, content=content, timestamp=datetime.now(ZoneInfo("UTC")).isoformat()))
        session["messages"] = session["messages"][-self.max_history:]

    def get_history(self, session_id):
        return list(self._session(session_id)["messages"])

    def state(self, session_id):
        return self._session(session_id)["state"]

    def clear_session(self, session_id):
        return self.sessions.pop(session_id, None) is not None


class ChatbotService:
    def __init__(self, today=None):
        self.session_manager = SessionManager()
        self.today = today or (lambda: datetime.now(ZoneInfo("Asia/Ho_Chi_Minh")).date())

    def classify_intent(self, message: str) -> Tuple[str, float]:
        text = norm(message)
        if is_room_search(text):
            return "search_new_room", .95
        electric = re.search(r"\b(?:kwh|cong to|tien dien|gia dien|dien sinh hoat|so dien|chu dien)\b|\bdien\b(?!\s+thoai)|\d\s*(?:kwh|so|chu)\b", text)
        water = re.search(r"\b(?:tien nuoc|gia nuoc|m3|m³|khoi nuoc|nuoc tinh|nuoc may)\b", text)
        if electric and water:
            return "ask_utility_fees", .95
        if electric:
            return "ask_electricity", .95
        if water:
            return "ask_water", .95
        if re.search(r"thu cung|nuoi cho|nuoi meo|\bpet\b|cho meo", text):
            return "ask_pet_policy", .93
        if re.search(r"hop dong|chu ky|ky so|qua han ky|cham dut|huy yeu cau|hoan coc|mat coc", text):
            return "ask_contact_contract", .93
        if re.search(r"dat coc|tien coc|coc may|chi phi|gia thue|gia phong|bao gia|gia ca|phi dich vu|tong.*tien", text):
            return "ask_price_fee", .93
        if re.search(r"lien he|so dien thoai|\bsdt\b|xem phong|hen xem|chu nha", text):
            return "ask_contact_contract", .90
        if re.search(r"may lanh|dieu hoa|may giat|gac|ban cong|tu lanh|tien ich|noi that|nau an|ve sinh|wifi|bep", text):
            return "ask_amenities", .90
        if re.search(r"o dau|dia chi|vi tri|quan may|gan truong|khu vuc nao", text):
            return "ask_location", .90
        if re.fullmatch(r"(?:xin chao|chao|hello|hi|alo)(?:\s+(?:ban|minh|bot|tro ly|ai))?[!. ]*", text):
            return "general_greeting", .95
        return "general_fallback", .60

    def respond(self, req: ChatbotRequest) -> ChatbotResponse:
        message = req.message.strip()
        text = norm(message)
        state = self.session_manager.state(req.session_id)
        ctx = req.context or ChatbotContext()
        room_key = str(ctx.room_id) if ctx.room_id is not None else None
        if state.get("room_key") != room_key:
            state.clear()
        state["room_key"] = room_key
        previous_district = state.get("district")
        district = nlp_service._extract_district(text) or ctx.district or previous_district
        if previous_district and district != previous_district:
            state.pop("electricity_rate", None)
        if district:
            state["district"] = district
        intent, confidence = self.classify_intent(message)
        search_followup = False
        if state.get("intent") == "search_new_room" and room_key is None:
            refinements = nlp_service.parse_query(message).filters
            has_refinement = refinements.district or refinements.max_price is not None or refinements.min_price is not None
            if intent == "general_fallback" and (has_refinement or re.search(r"\bre hon|phong khac|\bthem\b", text)):
                intent, confidence, search_followup = "search_new_room", .90, True
            elif intent == "search_new_room" and (re.match(r"(?:con|the|vay|neu)\b", text) or re.search(r"\bre hon\b", text)):
                search_followup = True
        if intent in {"ask_electricity", "ask_utility_fees"} and state.get("intent") not in {None, "ask_electricity", "ask_utility_fees"}:
            state.pop("electricity_rate", None)
        if intent == "general_fallback" and state.get("intent") in {"ask_electricity", "ask_water", "ask_utility_fees"}:
            if is_utility_followup(text):
                intent, confidence = state["intent"], .88
        self.session_manager.add_message(req.session_id, "user", message)
        room = ctx.room if ctx.room and str(ctx.room.room_id) == room_key else None
        sources, followups, suggested, entities = [], [], [], {}
        try:
            if intent in {"ask_electricity", "ask_utility_fees"}:
                reply, sources, followups, entities = electricity_reply(text, state, district, self.today())
                if room:
                    reply += "\n\nTin đang xem chưa có đơn giá điện riêng được lưu trên hệ thống; mình không suy ra mức thu từ giá thuê phòng."
                if intent == "ask_utility_fees":
                    reply += "\n\n" + water_reply(text)
            elif intent == "ask_water":
                reply = water_reply(text)
                followups = ["10 m³ nước, 15.000đ/m³ thì bao nhiêu?", "Tính tiền điện 150 kWh"]
            elif intent == "search_new_room":
                reply, suggested, entities = self._search(message, req.candidate_rooms, district,
                                                         state.get("search_filters") if search_followup else None)
                state["search_filters"] = entities
                followups = ["Cần kiểm tra những chi phí nào trước khi thuê?", "Thủ tục đặt cọc và hợp đồng thế nào?"]
            elif intent == "ask_price_fee":
                reply = self._fees(text, room, req.candidate_rooms, district)
                followups = ["Giá điện tại Quận 7 tính thế nào?", "Tiền nước tính theo m³ hay theo người?", "Nếu đã cọc mà muốn hủy thì sao?"]
            elif intent == "ask_pet_policy":
                if room:
                    explicit = any("thu cung" in norm(a) or "pet" in norm(a) for a in room.amenities)
                    reply = f"Tin “{room.title}” " + ("có ghi tiện ích cho nuôi thú cưng. Bạn nên xác nhận thêm loại thú, số lượng, vệ sinh và phụ phí trước khi thuê." if explicit else "chưa ghi rõ chính sách nuôi thú cưng. Điều này không có nghĩa là chủ nhà cấm nuôi. Hãy hỏi chủ nhà về loại thú được nuôi, phụ phí và điều kiện vệ sinh.")
                else:
                    reply = "Mỗi chủ nhà có chính sách thú cưng riêng. Hãy cho mình khu vực, ngân sách và loại thú bạn nuôi, hoặc mở một tin phòng để kiểm tra thông tin được đăng. Không nên đặt cọc trước khi xác nhận chính sách này."
                followups = ["Tìm phòng Quận 7 cho nuôi thú cưng", "Cần hỏi chủ nhà gì trước khi đặt cọc?"]
            elif intent == "ask_amenities":
                reply = f"Tin “{room.title}” ghi các tiện ích:\n" + "\n".join("• " + a for a in room.amenities) if room and room.amenities else "Mình chưa có danh sách tiện ích được xác nhận cho phòng bạn hỏi. Hãy mở tin phòng hoặc cho biết tiện ích bạn cần; mình không mặc định phòng nào cũng có máy lạnh, máy giặt hay bảo vệ."
                reply += "\n\nCần xác nhận thiết bị dùng riêng hay dùng chung, có tính phí và được bàn giao trong tình trạng nào."
            elif intent == "ask_location":
                reply = f"Tin “{room.title}” có địa chỉ được đăng: {room.address or room.district}. Bạn có thể dùng nút Google Maps trên tin để xem vị trí. Mình chưa xác minh khoảng cách, độ an toàn hay thời gian di chuyển thực tế." if room else "Bạn muốn tìm phòng ở khu vực nào, gần trường hay nơi làm việc nào? Cho mình thêm ngân sách và phương tiện di chuyển. Nếu đang quan tâm một tin, mở trang tin để mình đọc đúng địa chỉ."
            elif intent == "ask_contact_contract":
                reply = self._contract(text)
                followups = ["Đã cọc nhưng quá hạn ký thì sao?", "Hủy hợp đồng và hoàn cọc thế nào?", "Cần kiểm tra những chi phí nào trước khi thuê?"]
            elif intent == "general_greeting":
                reply = "Chào bạn! Mình có thể giải thích tiền điện, tiền nước, chi phí thuê, đặt cọc và luồng hợp đồng; hoặc tìm phòng từ danh sách hiện có. Ví dụ: “Giá điện Quận 7 khác Bình Thạnh không?” hoặc “150 kWh, chủ nhà thu 3.500đ/số thì hết bao nhiêu?”."
                followups = ["Giá điện từng khu vực khác nhau không?", "Tìm phòng Quận 7 dưới 5 triệu", "Thủ tục đặt cọc và hợp đồng thế nào?"]
            elif re.search(r"cam on|thanks", text):
                reply = "Không có gì! Bạn có thể gửi thêm số điện, đơn giá hoặc mở tin phòng cần hỏi để mình giải thích cụ thể hơn."
            else:
                reply = "Mình chưa xác định rõ bạn muốn hỏi điều gì. Bạn có thể nêu vấn đề và thêm khu vực hoặc tin phòng đang xem.\n\nMình hỗ trợ: tiền điện/nước và cách tính; giá thuê và các khoản phí; tiện ích/chính sách thú cưng; đặt cọc, ký và hủy hợp đồng; tìm phòng theo nhu cầu."
                followups = ["Giá điện tại Quận 7 tính thế nào?", "Các khoản phí khi thuê phòng gồm những gì?", "Tìm phòng Quận 7 dưới 5 triệu"]
        except ValueError as ex:
            reply = str(ex)
        if intent != "general_fallback":
            state["intent"] = intent
        self.session_manager.add_message(req.session_id, "assistant", reply)
        return ChatbotResponse(reply=reply, intent=intent, confidence=confidence, session_id=req.session_id,
                               suggested_rooms=suggested, entities=entities or None, sources=sources, follow_up_questions=followups)

    def _search(self, message, candidates, district, previous_filters=None):
        parsed = nlp_service.parse_query(message)
        filters = parsed.filters
        below = previous_filters.get("price_below") if previous_filters and filters.max_price is None else None
        if previous_filters and re.search(r"\bre hon\b", norm(message)) and previous_filters.get("lowest_price") is not None:
            below = previous_filters["lowest_price"]
        if previous_filters:
            for field in ("max_price", "min_price", "min_area", "max_area"):
                if getattr(filters, field) is None and previous_filters.get(field) is not None:
                    setattr(filters, field, previous_filters[field])
            if not filters.amenities:
                filters.amenities = previous_filters.get("amenities", [])
        district = filters.district or district
        filters.district = district
        if candidates is None:
            return "Mình chưa nhận được danh sách phòng còn trống từ hệ thống nên chưa thể xác nhận phòng phù hợp. Bạn có thể mở trang Phòng trọ và lọc theo khu vực, ngân sách.", [], {}
        results = []
        for room in candidates:
            if district and norm(room.district) != norm(district): continue
            if below is not None and room.price >= below: continue
            if filters.max_price is not None and room.price > filters.max_price: continue
            if filters.min_price is not None and room.price < filters.min_price: continue
            if filters.min_area is not None and room.area < filters.min_area: continue
            if filters.max_area is not None and room.area > filters.max_area: continue
            ams = [norm(a) for a in room.amenities]
            def has_amenity(desired):
                aliases = next((aliases for label, _, aliases in AMENITY_RULES if norm(label) == norm(desired)), [norm(desired)])
                return any(alias in actual for alias in aliases for actual in ams)
            if not all(has_amenity(a) for a in filters.amenities): continue
            results.append(room)
        results.sort(key=lambda room: (room.price, str(room.room_id)))
        if re.search(r"\bre nhat\b|gia thap nhat", norm(message)) and results:
            results = [room for room in results if room.price == results[0].price]
        items = [room.model_dump() for room in results[:3]]
        entities = filters.model_dump()
        if below is not None:
            entities.update(price_below=below, lowest_price=below)
        if not items:
            reply = f"Trong danh sách hiện tại chưa có phòng còn trống rẻ hơn {money(below)}/tháng" + (f" tại {district}" if district else "") + "." if below is not None else "Chưa có phòng còn trống khớp các điều kiện trong danh sách hiện tại."
            return reply + " Bạn có thể đổi ngân sách, khu vực hoặc bớt một tiện ích để tìm tiếp.", [], entities
        entities["lowest_price"] = results[0].price
        reply = f"Hiện có {len(results)} phòng còn trống khớp yêu cầu" + (f" tại {district}" if district else "") + " trong danh sách đang đăng. Các phòng có giá thấp nhất trong nhóm này:\n"
        reply += "\n".join(f"{index}. {room['title']}: {money(room['price'])}/tháng, {room['area']:g} m²." for index, room in enumerate(items, 1))
        reply += "\n\nBạn có thể bấm thẻ phòng để xem chi tiết. Đây là giá đang đăng, chưa bao gồm điện, nước và các phí chưa được chủ nhà xác nhận."
        return reply, items, entities

    def _fees(self, text, room, candidates, district):
        if room:
            head = f"Tin “{room.title}” tại {room.district}: {money(room.price)}/tháng, diện tích {room.area:g} m². Đây là giá thuê được đăng, chưa tự bao gồm các khoản khác."
        else:
            group = [r for r in candidates or [] if not district or norm(r.district) == norm(district)]
            head = (f"Trong {len(group)} tin còn trống" + (f" tại {district}" if district else "") + f", giá đang đăng từ {money(min(r.price for r in group))} đến {money(max(r.price for r in group))}/tháng. Đây là phạm vi các tin hiện có, không phải thống kê toàn thị trường.") if group else "Mình chưa có đủ tin phòng phù hợp để báo khoảng giá cho khu vực bạn hỏi. Bạn có thể mở một tin cụ thể hoặc cho mình khu vực và ngân sách."
        return head + "\n\nTrước khi thuê, nên tách rõ:\n• Tiền thuê: giá tháng đầu, các tháng sau, cách tính khi ở không đủ tháng.\n• Tiền cọc: số tiền, điều kiện hoàn/khấu trừ và thời điểm hoàn. Trên ứng dụng, đề xuất ban đầu thường bằng một tháng thuê; số tiền hai bên chấp nhận trong yêu cầu/hợp đồng mới là căn cứ.\n• Điện, nước: đơn giá, cách đo, công tơ riêng hay chung, thuế/phí đã gồm chưa.\n• Internet, xe, rác, dịch vụ: khoản bắt buộc và khoản theo mức dùng.\n\nỨng dụng hiện thanh toán cọc qua VNPAY nên tiền cọc phải là số nguyên từ 5.000 đến 9.999.999.999 đồng. Không cộng cọc thành chi phí mất hẳn mỗi tháng, và không tự coi mọi phòng có cùng đơn giá điện/nước. Bạn muốn mình giải thích hoặc tính khoản nào?"

    def _contract(self, text):
        if re.search(r"lien he|so dien thoai|\bsdt\b|hen xem|xem phong", text):
            return "Mở tin phòng và dùng mục liên hệ/nhắn tin đang hiển thị để trao đổi với chủ nhà. Mình không tự tạo số điện thoại hoặc xác nhận một lịch hẹn chưa được chủ nhà đồng ý. Khi xem, đối chiếu địa chỉ, ảnh, hiện trạng, phí và giấy tờ trước khi đặt cọc."
        return "Luồng thuê phòng trên SmartRental:\n1. Gửi yêu cầu với phòng, thời hạn, tiền cọc và điều khoản; cần hoàn tất eKYC theo yêu cầu ứng dụng.\n2. Chủ nhà chấp nhận: phòng được giữ và bạn có 24 giờ thanh toán cọc qua VNPAY.\n3. Sau khi hệ thống ghi nhận cọc, hai bên đọc cùng văn bản rồi ký trong 72 giờ, không vượt ngày kết thúc thuê. Đủ hai xác nhận, hợp đồng chuyển sang đang có hiệu lực. Nếu server bật ký thử nghiệm, đây không phải chữ ký số thật.\n4. Ngày thanh toán tiền thuê mặc định được lưu là ngày 05 hằng tháng, xem lại trên hợp đồng cụ thể.\n\nNếu muốn hủy: trước khi trả cọc, người thuê có thể hủy yêu cầu với lý do. Sau khi đã cọc, hoặc khi hợp đồng có hiệu lực, gửi đề xuất để bên còn lại xác nhận phương án cọc và ngày kết thúc nếu có. Quá hạn ký sẽ dừng ký và mở lại phòng; tiền cọc vẫn phải được thỏa thuận xử lý. Đồng ý hoàn cọc trên hệ thống chưa có nghĩa tiền đã được chuyển về tài khoản."


chatbot_service = ChatbotService()
