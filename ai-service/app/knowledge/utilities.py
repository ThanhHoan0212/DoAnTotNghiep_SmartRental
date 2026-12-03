"""Versioned reference facts and transparent estimates; never infer a landlord's rate."""
import json
import re
from datetime import date
from decimal import Decimal, ROUND_HALF_UP
from pathlib import Path

TARIFF = json.loads((Path(__file__).resolve().parents[2] / "data" / "electricity_tariff.json").read_text(encoding="utf-8"))


def number(value: str) -> float:
    value = value.strip()
    if re.fullmatch(r"\d{1,3}(?:[.,]\d{3})+", value):
        return float(value.replace(".", "").replace(",", ""))
    return float(value.replace(",", "."))


def money(value) -> str:
    rounded = Decimal(str(value)).quantize(Decimal("1"), rounding=ROUND_HALF_UP)
    return f"{int(rounded):,}".replace(",", ".") + " đ"


def quantity(value) -> str:
    return f"{value:g}".replace(".", ",")


def tiered_cost(kwh: float, tariff=TARIFF):
    if not 0 <= kwh <= 1_000_000:
        raise ValueError("Lượng điện phải từ 0 đến 1.000.000 kWh.")
    remaining = Decimal(str(kwh))
    previous = Decimal(0)
    total = Decimal(0)
    rows = []
    for bracket in tariff["brackets"]:
        limit = bracket["up_to_kwh"]
        used = remaining if limit is None else min(remaining, Decimal(limit) - previous)
        if used > 0:
            amount = used * bracket["vnd_per_kwh"]
            rows.append({"kwh": float(used), "unit_price": bracket["vnd_per_kwh"], "amount": float(amount)})
            total += amount
            remaining -= used
        if limit is not None:
            previous = Decimal(limit)
        if remaining <= 0:
            break
    return float(total), rows


def parse_usage(norm: str, kind: str):
    unit = r"(?:kwh|so(?:\s+dien)?|chu(?:\s+dien)?)" if kind == "electricity" else r"(?:m3|m³|khoi(?:\s+nuoc)?)"
    if re.search(r"-\s*\d[\d.,]*\s*" + unit + r"\b", norm):
        raise ValueError("Lượng sử dụng không được âm. Bạn kiểm tra lại số đã nhập nhé.")
    match = re.search(r"(?<![\d.,-])(\d+(?:[.,]\d+)?)\s*" + unit + r"\b", norm)
    if match:
        value = number(match.group(1))
        if value > 1_000_000:
            raise ValueError("Lượng sử dụng quá lớn để ước tính cho phòng trọ. Bạn kiểm tra lại đơn vị và chỉ số nhé.")
        return value
    if kind == "electricity":
        indexes = re.search(r"(?:cu|dau)(?:\s+ky)?\s*(?:la|:|=)?\s*(\d[\d.,]*)\D+?(?:moi|cuoi)(?:\s+ky)?\s*(?:la|:|=)?\s*(\d[\d.,]*)", norm)
        if indexes:
            old, new = number(indexes.group(1)), number(indexes.group(2))
            if new < old:
                raise ValueError("Chỉ số mới nhỏ hơn chỉ số cũ. Cần kiểm tra công tơ hoặc việc thay công tơ trước khi tính tiền.")
            if new - old > 1_000_000:
                raise ValueError("Chênh lệch chỉ số quá lớn. Bạn kiểm tra lại giúp mình nhé.")
            return new - old
    return None


def parse_rate(norm: str, kind: str):
    unit = r"(?:kwh|so|chu)" if kind == "electricity" else r"(?:m3|m³|khoi)"
    patterns = [
        r"(\d[\d.,]*)\s*(k|nghin|ngan)?\s*(?:d|dong|vnd)\s*(?:/|mot|1)?\s*" + unit + r"\b",
        r"(\d[\d.,]*)\s*(k|nghin|ngan)\s*/\s*" + unit + r"\b",
    ]
    if kind == "electricity":
        patterns.append(r"(?:chu\s*(?:nha|tro)\s*thu|gia\s+dien|don\s+gia)\s*(?:la|:)?\s*(\d[\d.,]*)\s*(k|nghin|ngan)?\b")
    for pattern in patterns:
        match = re.search(pattern, norm)
        if match:
            value = number(match.group(1)) * (1000 if match.group(2) else 1)
            if kind == "electricity" and re.match(r"\s*(?:d|dong|vnd)?\s*/\s*(?:m3|m³|khoi)", norm[match.end():]):
                continue
            if match.group(0).startswith("gia dien") and not match.group(2) and 1900 <= value <= 2100:
                continue  # A bare year such as "giá điện 2026" is not a supplied unit price.
            if not 0 < value <= 1_000_000:
                raise ValueError("Đơn giá chưa hợp lệ. Hãy nhập rõ, ví dụ 3.500đ/kWh hoặc 15.000đ/m³.")
            return value
    return None


def electricity_reply(norm: str, state: dict, district: str | None, today: date):
    usage = parse_usage(norm, "electricity")
    rate = parse_rate(norm, "electricity")
    household = bool(re.search(r"\b(?:evn|dien luc|bac thang|bieu gia|mot ho|1 ho)\b", norm))
    if household:
        state.pop("electricity_rate", None)
    if rate is not None:
        state["electricity_rate"] = rate
    elif not household:
        rate = state.get("electricity_rate")
    effective = date.fromisoformat(TARIFF["effective_from"])
    fresh = effective <= today <= date.fromisoformat(TARIFF["review_due"])
    historical = re.search(r"(?:thang|ky)\s*(\d{1,2})\s*[/\-]\s*(20\d{2})", norm)
    wrong_period = historical and 1 <= int(historical.group(1)) <= 12 and date(int(historical.group(2)), int(historical.group(1)), 1) < effective
    location = f" tại {district}" if district else " khi thuê phòng"
    paragraphs = [f"Tiền điện{location}",
        "Với cùng nhóm điện sinh hoạt và điều kiện áp giá, biểu giá điện lực không chia mức riêng chỉ vì khác quận. Khoản chủ trọ thu còn phụ thuộc công tơ, hợp đồng mua điện và định mức đã đăng ký."]
    explain_meter = bool(re.search(r"cong to phu.*(?:khac|la gi)|hop dong dien rieng.*(?:khac|la gi)", norm))
    if explain_meter:
        paragraphs.append("Công tơ phụ chỉ đo phần điện phòng bạn sử dụng sau công tơ tổng, thường để chủ trọ phân bổ tiền điện. Hợp đồng điện riêng là hợp đồng mua điện cho điểm sử dụng với bên bán điện, có mã khách hàng và hóa đơn tương ứng. Có công tơ phụ không tự làm phòng trở thành một hộ có định mức riêng.")
    entities = {"district": district, "usage_kwh": usage, "unit_price": rate, "tariff_effective_from": TARIFF["effective_from"], "reference_fresh": fresh}
    if usage is not None and rate is not None:
        cost = float(Decimal(str(usage)) * Decimal(str(rate)))
        paragraphs.append(f"Theo đơn giá bạn cung cấp:\n{quantity(usage)} kWh × {money(rate)}/kWh = {money(cost)}.\nĐây là phép tính theo thông tin bạn nhập, không phải xác nhận đơn giá chủ trọ thu là đúng quy định. Chưa cộng VAT hay khoản thu khác chưa được bạn nêu.")
        entities.update({"calculation_basis": "user_provided_flat_rate", "subtotal_vnd": cost})
    elif usage is not None and fresh and not wrong_period:
        cost, rows = tiered_cost(usage)
        lines = [f"• {quantity(row['kwh'])} kWh × {money(row['unit_price'])} = {money(row['amount'])}" for row in rows]
        paragraphs.append("Ví dụ theo điện sinh hoạt cho 1 hộ đủ định mức, đủ một tháng (chưa gồm VAT):\n" + "\n".join(lines) + f"\nTổng {quantity(usage)} kWh: {money(cost)}. Đây là trường hợp minh họa, không mặc định mọi phòng trọ đều có một định mức hộ riêng.")
        entities.update({"calculation_basis": "illustrative_full_month_one_household", "subtotal_vnd": cost, "breakdown": rows})
    elif not wrong_period and not explain_meter:
        bands = [f"• Đến 100 kWh: {money(TARIFF['brackets'][0]['vnd_per_kwh'])}/kWh",
                 f"• Trên 100–200 kWh: {money(TARIFF['brackets'][1]['vnd_per_kwh'])}/kWh",
                 f"• Trên 200–400 kWh: {money(TARIFF['brackets'][2]['vnd_per_kwh'])}/kWh",
                 f"• Trên 400–700 kWh: {money(TARIFF['brackets'][3]['vnd_per_kwh'])}/kWh",
                 f"• Trên 700 kWh: {money(TARIFF['brackets'][4]['vnd_per_kwh'])}/kWh"]
        paragraphs.append("Biểu điện sinh hoạt tham khảo, áp dụng từ 01/11/2026, chưa gồm VAT:\n" + "\n".join(bands) + "\nĐiện dùng ở bậc nào tính theo giá của bậc đó, không lấy toàn bộ số điện nhân giá bậc cao nhất.")
    if rate is not None and usage is None:
        paragraphs.append(f"Mình ghi nhận đơn giá bạn nêu là {money(rate)}/kWh. Bạn dùng bao nhiêu kWh trong kỳ? Mình sẽ tính theo đúng đơn giá này, không tự xem đây là giá điện lực.")
    if wrong_period:
        paragraphs.append("Kỳ hóa đơn bạn hỏi có trước 01/11/2026. Mình chưa có biểu giá đã kiểm chứng cho kỳ đó nên không dùng bảng mới để tính ngược hóa đơn cũ.")
    if not fresh:
        paragraphs.append("Bảng tham khảo đã quá thời hạn rà soát hoặc chưa đến ngày áp dụng. Mình chưa xác nhận đây là giá hiện hành; hãy kiểm tra nguồn điện lực trước khi dùng để tính hóa đơn.")
    paragraphs.append("Với nhà trọ:\n• Có hợp đồng điện riêng: đối chiếu đúng loại giá và định mức trên hóa đơn điện lực.\n• Dùng chung công tơ tổng: cần biết cách kê khai người ở và cách phân bổ tiền điện; công tơ phụ riêng cho phòng chưa đồng nghĩa có hợp đồng điện riêng.\n• Theo hướng dẫn về người thuê nhà, 4 người đã kê khai tương ứng 1 định mức hộ. Trường hợp thuê dưới 12 tháng và không kê khai đầy đủ số người có cách áp giá riêng; không mặc định mỗi phòng được một hộ.")
    if rate is not None and usage is not None:
        paragraphs.append("Mình đã có số kWh và đơn giá bạn nêu. Để đối chiếu cách thu, bạn chỉ cần bổ sung: phòng dùng hợp đồng điện riêng hay công tơ tổng, và giá này đã gồm thuế/phí chưa?")
    elif usage is not None:
        paragraphs.append("Bạn đã cung cấp số điện. Để tính đúng trường hợp phòng trọ của bạn, cần thêm đơn giá đang bị thu và cách đăng ký/phân bổ công tơ.")
    else:
        paragraphs.append("Để kiểm tra khoản đang bị thu, bạn cho mình biết phòng dùng hợp đồng điện riêng hay công tơ tổng, số kWh/tháng và đơn giá chủ trọ báo nhé. Có thể nhập: “150 kWh, chủ nhà thu 3.500đ/số”.")
    return "\n\n".join(paragraphs), TARIFF["sources"], ["Tính 150 kWh theo biểu điện sinh hoạt", "150 kWh, chủ nhà thu 3.500đ/số", "Công tơ phụ khác hợp đồng điện riêng thế nào?"], entities


def water_reply(norm: str):
    usage, rate = parse_usage(norm, "water"), parse_rate(norm, "water")
    paragraphs = ["Tiền nước khi thuê phòng", "Giá nước có thể khác theo địa phương, đơn vị cấp nước, nhóm sử dụng và định mức. Hiện mình chưa có bảng giá nước đã kiểm chứng cho từng khu vực nên không tự đưa một đơn giá chung."]
    if usage is not None and rate is not None:
        cost = float(Decimal(str(usage)) * Decimal(str(rate)))
        paragraphs.append(f"Theo thông tin bạn cung cấp: {quantity(usage)} m³ × {money(rate)}/m³ = {money(cost)}. Chưa cộng thuế, phí thoát nước hoặc khoản khác. Đây là phép tính tham khảo, không xác nhận mức thu là đúng quy định.")
    paragraphs.append("Hãy kiểm tra nước tính theo m³, theo người hay khoán theo phòng; có đồng hồ riêng không; giá đã gồm thuế và phí chưa. Bạn có thể gửi khu vực, đơn giá và số m³, ví dụ “10 m³, 15.000đ/m³” để mình tính giúp.")
    return "\n\n".join(paragraphs)
