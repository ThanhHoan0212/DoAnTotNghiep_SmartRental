"""Known-intent Vietnamese scenarios. Generate labels BEFORE calling the parser."""
import random
import re
import unicodedata
from collections import Counter, defaultdict
from dataclasses import dataclass

from app.ml.external_data import fingerprint
from app.schemas.chatbot import ChatbotRequest, ChatbotRoom
from app.services.chatbot_service import ChatbotService
from app.services.nlp_service import NlpQueryParserService

DISTRICTS = ("Gò Vấp", "Bình Thạnh", "Tân Bình", "Thủ Đức", "Quận 1", "Quận 3", "Quận 7",
             "Quận 10", "Quận 12", "Phú Nhuận", "Tân Phú", "Bình Tân")
AC, WIFI, BALCONY, LOFT = "máy lạnh", "wifi miễn phí", "ban công", "gác lửng"


def plain(text):
    return "".join(c for c in unicodedata.normalize("NFD", text.casefold().replace("đ", "d"))
                   if not unicodedata.combining(c))


@dataclass(frozen=True)
class Intent:
    districts: tuple
    low: int | None = None
    high: int | None = None
    small: int | None = None
    large: int | None = None
    required: tuple = ()
    excluded: tuple = ()
    either: tuple = ()
    optional: tuple = ()

    def accepts(self, item):
        features = set(item.amenities)
        return (item.district in self.districts
                and (self.low is None or item.price >= self.low)
                and (self.high is None or item.price <= self.high)
                and (self.small is None or item.area >= self.small)
                and (self.large is None or item.area <= self.large)
                and features.issuperset(self.required) and features.isdisjoint(self.excluded)
                and (not self.either or not features.isdisjoint(self.either)))


def scenarios(split):
    """Distinct utterance families, no generated sentences reused between splits."""
    if split not in ("dev", "test"):
        raise ValueError(split)
    for i, d in enumerate(DISTRICTS):
        for j in range(20):
            alt = DISTRICTS[(i + 1 + j % 11) % len(DISTRICTS)]
            cap = 2_250_000 + 250_000 * j
            digits = f"{cap / 1_000_000:g}".replace(".", ",")
            size = 14 + j
            if split == "dev":
                cases = [
                    ("decimal", f"Cần trọ {d} dưới {digits} triệu", Intent((d,), high=cap)),
                    ("formatted_vnd", f"Phòng {d} giá tối đa {cap:,} đồng".replace(",", "."),
                     Intent((d,), high=cap)),
                    ("lower_k", f"Tìm phòng {d} từ {cap // 1000}k trở lên", Intent((d,), low=cap)),
                    ("area_ceiling", f"Thuê phòng {d} không quá {size}m² giá {digits}tr",
                     Intent((d,), high=cap, large=size)),
                    ("optional", f"Phòng tại {d} không cần máy lạnh, có wifi dưới {digits} triệu",
                     Intent((d,), high=cap, required=(WIFI,), optional=(AC,))),
                    ("min_area", f"Phòng {d} ít nhất {size} m2, tầm {digits} củ", Intent((d,), high=cap, small=size)),
                    ("budget", f"Phòng ở {d} không quá {digits} triệu có gác", Intent((d,), high=cap, required=(LOFT,))),
                    ("area_band", f"Tìm phòng {d} từ {size}m2 đến {size+10}m2", Intent((d,), small=size, large=size+10)),
                ]
            else:
                cases = [
                    ("decimal", f"Bạn tìm giúp phòng ở {d}, ngân sách dưới {digits} triệu nhé",
                     Intent((d,), high=cap)),
                    ("negation", f"Phòng {d} tối đa {digits}tr, có wifi nhưng k có điều hoà",
                     Intent((d,), high=cap, required=(WIFI,), excluded=(AC,))),
                    ("no_accents", plain(f"tìm trọ {d} từ 2 đến {digits} triệu có gác"),
                     Intent((d,), low=2_000_000, high=cap, required=(LOFT,))),
                    ("district_or", f"Muốn thuê phòng {d} hay {alt} dưới {digits} củ",
                     Intent((d, alt), high=cap)),
                    ("amenity_or", f"Phòng {d} có ban công hoặc máy lạnh, giá {digits} triệu trở xuống",
                     Intent((d,), high=cap, either=(BALCONY, AC))),
                    ("optional", f"Phòng {d} có ban công, ko cần điều hòa, trên {size} m²",
                     Intent((d,), small=size, required=(BALCONY,), optional=(AC,))),
                    ("area_range", f"Cho mình xem phòng rộng {size} m² - {size+8} m² ở {d} nhé",
                     Intent((d,), small=size, large=size+8)),
                    ("vnd", f"Kiếm phòng trọ {d} không quá {cap:,}đ một tháng".replace(",", "."),
                     Intent((d,), high=cap)),
                    ("lower_k", f"Phòng trọ tại {d} trên {cap // 1000}k có máy lạnh",
                     Intent((d,), low=cap, required=(AC,))),
                    ("area_max", f"Phòng trọ {d} diện tích tối đa {size} mét vuông, giá {digits} triệu",
                     Intent((d,), high=cap, large=size)),
                    ("short_price", f"Phòng {d} khoảng {j+2}tr5, có gác và wifi",
                     Intent((d,), high=(j+2)*1_000_000+500_000, required=(LOFT, WIFI))),
                    ("both_bounds", f"Muốn thuê phòng {d} rộng từ {size}m², ngân sách {digits} triệu trở lên",
                     Intent((d,), low=cap, small=size)),
                ]
            yield from cases


def mismatches(gold, got):
    checks = {
        "districts": set(gold.districts) == set(got.districts),
        "price": (gold.low, gold.high) == (got.min_price, got.max_price),
        "area": (gold.small, gold.large) == (got.min_area, got.max_area),
        "amenities": (set(gold.required) == set(got.amenities)
                      and set(gold.excluded) == set(got.excluded_amenities)
                      and set(gold.optional) == set(got.optional_amenities)
                      and ([set(gold.either)] if gold.either else []) == [set(g) for g in got.amenity_groups]),
    }
    return [name for name, match in checks.items() if not match]


def measure_number(counts, actual, low, high):
    # A range can describe several units in one ad and is not a single price or area.
    numbers = {v for v in (low, high) if v is not None}
    if len(numbers) == 2:
        counts["ranges"] += 1
    elif numbers:
        counts["predicted"] += 1
        counts["correct"] += int(abs(numbers.pop() - actual) < 1e-6)


def title_fields(rooms, parser):
    # The location in the structured address is a proxy: a title can refer to another nearby district.
    districts = defaultdict(Counter)
    numeric = {name: Counter(predicted=0, correct=0, ranges=0) for name in ("price", "area")}
    predicted = correct = explicit = explicit_ok = 0
    for room in rooms:
        parsed = parser.parse_query(room.title)
        measure_number(numeric["price"], room.price, parsed.minPrice, parsed.maxPrice)
        measure_number(numeric["area"], room.area, parsed.minArea, parsed.maxArea)
        prediction = parsed.district
        district = districts[room.district]
        district["n"] += 1
        district["predicted"] += int(bool(prediction))
        predicted += int(bool(prediction))
        same = prediction == room.district
        correct += int(same)
        district["correct"] += int(same)
        label = plain(room.district)
        pattern = r"(?:quan|q)\.?\s*0?" + label[5:] if label.startswith("quan ") else re.escape(label)
        if re.search(r"\b" + pattern + r"\b", plain(room.title)):
            explicit += 1
            explicit_ok += int(same)
            district["explicit"] += 1
            district["explicit_correct"] += int(same)
    location = dict(n=len(rooms), predicted=predicted, correct=correct, explicit=explicit,
                    explicit_correct=explicit_ok, by_district=dict(sorted(districts.items())))
    return {"title_location": location, "title_numbers": numeric}


def evaluate_search(rooms, split):
    parser, bot = NlpQueryParserService(), ChatbotService()
    rng = random.Random(173 if split == "dev" else 317)
    # Amenities here are simulated flags. They are not inferred by the model being tested.
    catalog = [ChatbotRoom(room_id=r.key, title="Phòng", district=r.district, price=r.price, area=r.area,
                           amenities=[a for a in (AC, WIFI, BALCONY, LOFT) if rng.random() < .5]) for r in rooms]
    by_district = defaultdict(list)
    for item in catalog:
        by_district[item.district].append(item)
    families, chat, fields, rows = defaultdict(Counter), Counter(), Counter(), []
    seen = set()
    for family, query, gold in scenarios(split):
        if query in seen:
            raise ValueError("Duplicated question")
        seen.add(query)
        summary = families[family]
        parsed = parser.parse_query(query).filters
        errors = mismatches(gold, parsed)
        summary["n"] += 1
        summary["correct"] += int(not errors)
        fields.update(errors)
        row = {"family": family, "query": query, "wrong": ",".join(errors),
               "expected": gold.__dict__, "parsed": parsed.model_dump()}
        # Every fifth scenario, with a fresh session. Compare ordered IDs, not answer phrasing.
        if summary["n"] % 5 == 0:
            local = by_district[gold.districts[0]]
            candidates = list({r.room_id: r for r in rng.sample(catalog, 64) + rng.sample(local, min(24, len(local)))}.values())
            expected = sorted([r for r in candidates if gold.accepts(r)], key=lambda r: (r.price, r.room_id))[:3]
            answer = bot.respond(ChatbotRequest(message=query, session_id=fingerprint(query), candidate_rooms=candidates))
            actual = [r["room_id"] for r in answer.suggested_rooms]
            expected_ids = [r.room_id for r in expected]
            ok = answer.intent == "search_new_room" and expected_ids == actual
            chat["n"] += 1
            chat["correct"] += int(ok)
            chat["nonempty"] += int(bool(expected))
            chat["correct_nonempty"] += int(ok and bool(expected))
            chat["empty_wrong"] += int(not expected and bool(actual))
            positions = {room.room_id: i for i, room in enumerate(candidates)}
            row.update(chat_correct=ok, intent=answer.intent,
                       expected_top3=" ".join(str(positions[key]) for key in expected_ids),
                       returned_top3=" ".join(str(positions.get(key, -1)) for key in actual))
        rows.append(row)
    return {"n": len(seen), "correct": sum(x["correct"] for x in families.values()),
            "family": dict(families), "field_errors": dict(fields), "chat": dict(chat),
            **title_fields(rooms, parser),
            "questions_sha256": fingerprint("\n".join(sorted(seen)))}, rows
