import logging
import re
import unicodedata
from typing import Any, Dict, List, Optional, Tuple

from app.schemas.nlp import ParsedFilters, ParseQueryRequest, ParseQueryResponse

logger = logging.getLogger("ai_service.nlp")


def remove_accents(input_str: str) -> str:
    """Loại bỏ dấu tiếng Việt để đối chiếu từ khóa không phân biệt dấu"""
    if not input_str:
        return ""
    nfkd = unicodedata.normalize("NFKD", input_str)
    no_accents = "".join([c for c in nfkd if not unicodedata.combining(c)])
    return no_accents.replace("đ", "d").replace("Đ", "D")


_NUMBERED_DISTRICT = re.compile(r"\b(?:q\.?|quan)\s*0?([1-9]|1[0-2])\b")
_PRICE_UNIT = r"(?:trieu|tr|cu)\b"
_AREA_UNIT = r"(?:m2|met vuong)\b"
_NUMBER = r"(\d{1,9}(?:\.\d{1,6})?)"


def _bounds(text: str, unit: str, *, budget: bool) -> Tuple[Optional[float], Optional[float]]:
    """A lone price is a budget ceiling, a lone area is a minimum."""
    text = re.sub(r"(?<=\d),(?=\d)", ".", text)

    def value(number):
        return round(float(number) * 1_000_000) if budget else float(number)

    interval = re.search(
        rf"(?<![\w.]){_NUMBER}\s*(?:{unit})?\s*(?:den|toi|-)\s*{_NUMBER}\s*{unit}", text)
    if interval:
        return value(interval[1]), value(interval[2])

    amount = rf"{_NUMBER}\s*{unit}"
    text = re.sub(rf"({amount})\s+tro\s+len\b", r"tu \1", text)
    text = re.sub(rf"({amount})\s+tro\s+xuong\b", r"toi da \1", text)
    lower = re.search(rf"(?:\b(?:tren|lon hon|toi thieu|tu|it nhat|rong hon)|>=?)\s*{amount}", text)
    upper = re.search(rf"(?:\b(?:duoi|nho hon|toi da|khong qua|khong vuot qua)|<=?)\s*{amount}", text)
    if lower or upper:
        return value(lower[1]) if lower else None, value(upper[1]) if upper else None
    single = re.search(rf"(?<!\d){amount}", text)
    if not single:
        return None, None
    limit = value(single[1])
    return (None, limit) if budget else (limit, None)


DISTRICT_ALIASES: Dict[str, str] = {
    # Quận trung tâm
    "q1": "Quận 1", "q.1": "Quận 1", "quan 1": "Quận 1", "quan nhat": "Quận 1", "quận nhất": "Quận 1",
    "q2": "Quận 2", "q.2": "Quận 2", "quan 2": "Quận 2",
    "q3": "Quận 3", "q.3": "Quận 3", "quan 3": "Quận 3",
    "q4": "Quận 4", "q.4": "Quận 4", "quan 4": "Quận 4",
    "q5": "Quận 5", "q.5": "Quận 5", "quan 5": "Quận 5",
    "q6": "Quận 6", "q.6": "Quận 6", "quan 6": "Quận 6",
    "q7": "Quận 7", "q.7": "Quận 7", "quan 7": "Quận 7",
    "q8": "Quận 8", "q.8": "Quận 8", "quan 8": "Quận 8",
    "q9": "Quận 9", "q.9": "Quận 9", "quan 9": "Quận 9",
    "q10": "Quận 10", "q.10": "Quận 10", "quan 10": "Quận 10",
    "q11": "Quận 11", "q.11": "Quận 11", "quan 11": "Quận 11",
    "q12": "Quận 12", "q.12": "Quận 12", "quan 12": "Quận 12",
    # Các quận huyện tên chữ
    "binh thanh": "Bình Thạnh", "bt": "Bình Thạnh",
    "go vap": "Gò Vấp", "gv": "Gò Vấp",
    "phu nhuan": "Phú Nhuận", "pn": "Phú Nhuận",
    "tan binh": "Tân Bình",
    "tan phu": "Tân Phú",
    "binh tan": "Bình Tân",
    "tp thu duc": "Thủ Đức", "thanh pho thu duc": "Thủ Đức", "thu duc": "Thủ Đức",
    "nha be": "Nhà Bè",
    "hoc mon": "Hóc Môn",
    "binh chanh": "Bình Chánh",
    "cu chi": "Củ Chi",
    "can gio": "Cần Giờ"
}

# Tiện ích chuẩn hóa và các từ khóa liên quan
AMENITY_RULES: Dict[str, List[str]] = {
    "chỗ để xe": ["de xe", "cho de xe", "gui xe", "bai xe", "cho dau xe"],
    "ban công": ["ban cong", "ban cong thoang"],
    "cửa sổ": ["cua so"],
    "nội thất": ["noi that", "full noi that", "day du noi that"],
    "máy lạnh": ["may lanh", "dieu hoa", "may lanh tiet kiem"],
    "máy giặt": ["may giat", "may giat chung", "may giat rieng"],
    "tủ lạnh": ["tu lanh"],
    "gác lửng": ["gac lung", "gac xep", "co gac", "gac"],
    "vệ sinh khép kín": ["khep kin", "ve sinh khep kin", "wc rieng", "ve sinh rieng"],
    "khu vực bếp": ["bep", "ke bep", "nau an", "bep rieng"],
    "giờ giấc tự do": ["gio giac tu do", "tu do", "khong chung chu", "gio tu do"],
    "wifi miễn phí": ["wifi", "mang", "internet"],
    "cho nuôi thú cưng": ["nuoi thu cung", "thu cung", "pet", "cho meo", "nuoi meo", "nuoi cho"],
    "thang máy": ["thang may"],
    "bảo vệ 24/7": ["bao ve", "an ninh", "camera", "khoa van tay"],
    "bình nóng lạnh": ["nong lanh", "binh nong lanh", "nuoc nong"],
}

_AMENITY_LABELS = {alias: label for label, aliases in AMENITY_RULES.items() for alias in aliases}
_AMENITY_PATTERN = re.compile(
    r"\b(?:" + "|".join(re.escape(alias) for alias in sorted(_AMENITY_LABELS, key=len, reverse=True)) + r")\b"
)
_NEGATED_AMENITY = re.compile(r"\b(?:khong|ko|k|khg|hong)(?: co)? $")

ROOM_TYPE_KEYWORDS = [
    ("chung cư mini", ["chung cu mini", "ccmn"]),
    ("studio", ["studio"]),
    ("căn hộ dịch vụ", ["can ho dich vu", "chdv"]),
    ("phòng trọ", ["phong tro", "nha tro"]),
    ("ở ghép", ["o ghep", "tim ban o ghep"])
]


class NlpQueryParserService:
    def parse_query(self, query: str, catalog: Optional[Dict[str, str]] = None) -> ParseQueryResponse:
        """
        Phân tích câu truy vấn tự nhiên tiếng Việt và trích xuất các thực thể tìm kiếm:
        1. Khoảng giá (min_price, max_price)
        2. Khu vực (Quận / Huyện)
        3. Diện tích (min_area, max_area)
        4. Tiện ích (amenities)
        5. Loại phòng / Từ khóa
        6. Điểm tin cậy (confidence)
        """
        raw_text = query.strip()
        lower_raw = raw_text.lower()
        normalized = re.sub(r"\s+", " ", remove_accents(lower_raw))

        # 1. Trích xuất Quận/Huyện
        districts = list(dict.fromkeys(d for part in re.split(r"\b(?:hoac|hay)\b", normalized)
                                       if (d := self._extract_district(part))))
        detected_district = districts[0] if districts else None

        # Tách số quận trước khi đọc khoảng giá, ví dụ "Q7 - 3 triệu".
        amounts = _NUMBERED_DISTRICT.sub(" ", normalized).replace("–", "-").replace("—", "-")
        min_price, max_price = self._extract_price(amounts)
        min_area, max_area = self._extract_area(amounts)

        # 4. Trích xuất Tiện ích
        detected_amenities, excluded_amenities, amenity_groups, optional = self._extract_amenities(normalized, catalog)

        # 5. Trích xuất Loại phòng / Keyword
        keyword = self._extract_keyword(normalized)

        # 6. Tính toán Độ tin cậy (Confidence)
        confidence = self._calculate_confidence(
            district=detected_district,
            min_price=min_price,
            max_price=max_price,
            min_area=min_area,
            amenities=detected_amenities + excluded_amenities + [a for group in amenity_groups for a in group],
            keyword=keyword
        )

        filters = ParsedFilters(
            max_price=max_price,
            min_price=min_price,
            district=detected_district,
            amenities=detected_amenities,
            districts=districts,
            amenity_groups=amenity_groups,
            optional_amenities=optional,
            excluded_amenities=excluded_amenities,
            min_area=min_area,
            max_area=max_area
        )

        return ParseQueryResponse(
            success=True,
            originalQuery=raw_text,
            keyword=keyword,
            district=detected_district,
            minPrice=min_price,
            maxPrice=max_price,
            minArea=min_area,
            maxArea=max_area,
            detectedAmenities=detected_amenities,
            districts=districts,
            amenityGroups=amenity_groups,
            excludedAmenities=excluded_amenities,
            confidence=round(confidence, 2),
            source="AI_SERVICE",
            filters=filters
        )

    def _extract_district(self, norm_text: str) -> Optional[str]:
        numbered = _NUMBERED_DISTRICT.search(norm_text)
        if numbered:
            return f"Quận {numbered.group(1)}"
        # Sắp xếp các alias theo độ dài giảm dần để ưu tiên match cụm dài trước (vd: "tp thu duc" trước "thu duc")
        sorted_aliases = sorted(DISTRICT_ALIASES.keys(), key=len, reverse=True)
        for alias in sorted_aliases:
            pattern = r"(?:\b|^)" + re.escape(alias) + r"(?:\b|$)"
            if re.search(pattern, norm_text):
                return DISTRICT_ALIASES[alias]
        return None

    def _extract_price(self, text: str) -> Tuple[Optional[float], Optional[float]]:
        # Khoảng trắng trước diện tích không biến "3tr 25 m²" thành "3tr25".
        text = re.sub(rf"\d+(?:[.,]\d+)?\s*{_AREA_UNIT}", " ", text)
        text = re.sub(r"(\d+)\s*(?:trieu|tr|cu)\s*ruoi\b", r"\1.5 trieu", text)
        text = re.sub(r"(\d+)\s*(?:trieu|tr)\s*(\d{3})\s*(?:k|nghin|ngan)?\b", r"\1.\2 trieu", text)
        text = re.sub(r"(\d+)\s*tr(\d{1,2})\b", r"\1.\2 trieu", text)
        # A following headcount or number of rooms is not a fractional rent.
        text = re.sub(r"(\d+)\s*(?:trieu|tr)\s+(\d)\b(?!\s*(?:nguoi|ban|xe|phong|pn|lau|tang|thang|nam|nu)\b)",
                      r"\1.\2 trieu", text)

        def millions(match):
            amount = int(re.sub(r"\D", "", match["amount"] or match["grouped"]))
            if match["thousands"]:
                amount *= 1_000
            return f"{amount // 1_000_000}.{amount % 1_000_000:06d} trieu"

        text = re.sub(
            r"(?<![\w.,])(?:(?P<amount>\d{1,3}(?:[.,]\d{3}){2}|\d{6,9}|\d{3,5})\s*"
            r"(?:(?P<thousands>k|nghin|ngan)\b|(?:vnd|dong|d)\b|(?=/\s*thang\b))"
            r"|(?P<grouped>\d{1,2}(?:[.,]\d{3}){2})\b(?![.,]\d))", millions, text)
        return _bounds(text, _PRICE_UNIT, budget=True)

    def _extract_area(self, text: str) -> Tuple[Optional[float], Optional[float]]:
        return _bounds(text, _AREA_UNIT, budget=False)

    def _extract_amenities(self, norm_text: str, catalog=None) -> Tuple[List[str], List[str], List[List[str]], List[str]]:
        text = re.sub(r"\s+", " ", norm_text)
        groups, excluded, optional = [], [], []
        pattern = _AMENITY_PATTERN
        labels = _AMENITY_LABELS
        if catalog:
            labels = {**catalog, **_AMENITY_LABELS}
            pattern = re.compile(r"\b(?:" + "|".join(re.escape(key) for key in sorted(labels, key=len, reverse=True)) + r")\b")
        previous_end, mode = 0, "required"
        for match in pattern.finditer(text):
            prefix = text[previous_end:match.start()]
            connector = prefix.strip()
            if re.search(r"\b(?:(?:khong|ko|k|khg|hong) can(?: co)?|bo(?: yeu cau| dieu kien)?|khong bat buoc) $", prefix):
                mode = "optional"
            elif _NEGATED_AMENITY.search(prefix):
                mode = "excluded"
            elif connector not in {"va", "hoac", "hay"}:
                mode = "required"
            label = labels[match.group()]
            if mode == "optional":
                optional.append(label)
            if mode == "excluded" and label not in excluded:
                excluded.append(label)
            elif mode == "required":
                if connector in {"hoac", "hay", "hoac co", "hay co"} and groups:
                    if label not in groups[-1]:
                        groups[-1].append(label)
                else:
                    groups.append([label])
            previous_end = match.end()
        return list(dict.fromkeys(g[0] for g in groups if len(g) == 1)), excluded, [g for g in groups if len(g) > 1], optional

    def _extract_keyword(self, norm_text: str) -> Optional[str]:
        for kw_name, aliases in ROOM_TYPE_KEYWORDS:
            for alias in aliases:
                if alias in norm_text:
                    return kw_name
        return None

    def _calculate_confidence(
        self,
        district: Optional[str],
        min_price: Optional[float],
        max_price: Optional[float],
        min_area: Optional[float],
        amenities: List[str],
        keyword: Optional[str]
    ) -> float:
        """
        Tính điểm tin cậy dựa trên số lượng và mức độ rõ ràng của thực thể trích xuất
        """
        score = 0.40  # Mức sàn khi có truy vấn

        if district:
            score += 0.25
        if max_price is not None or min_price is not None:
            score += 0.20
        if amenities:
            score += min(0.15, len(amenities) * 0.08)
        if min_area is not None:
            score += 0.10
        if keyword:
            score += 0.05

        return min(0.98, max(0.25, score))


nlp_service = NlpQueryParserService()
