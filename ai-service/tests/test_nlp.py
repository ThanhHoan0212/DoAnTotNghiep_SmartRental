import pytest
from httpx import ASGITransport, AsyncClient
from app.main import app
from app.core.config import settings


@pytest.fixture
def auth_headers():
    return {"X-Internal-Api-Key": settings.INTERNAL_API_KEY}


@pytest.mark.asyncio
async def test_nlp_parse_unauthorized():
    """Kiểm tra chặn phân tích NLP nếu thiếu API key nội bộ"""
    payload = {"query": "tìm phòng trọ quận 1"}
    async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as ac:
        response = await ac.post("/ai/nlp/parse-query", json=payload)
    assert response.status_code == 401
    assert response.json()["error_code"] == "MISSING_API_KEY"


@pytest.mark.parametrize(("alias", "district"), [("Q. 01", "Quận 1"), ("Q10", "Quận 10"), ("Quận 12", "Quận 12")])
def test_distinguishes_whole_district_numbers(alias, district):
    from app.services.nlp_service import nlp_service
    assert nlp_service.parse_query(f"Tìm phòng {alias}").district == district


@pytest.mark.parametrize(("query", "minimum", "maximum"), [
    ("Phòng giá 2,5 triệu", None, 2_500_000),
    ("Phòng giá 2.5 triệu", None, 2_500_000),
    ("Phòng 2,5 triệu trở lên", 2_500_000, None),
    ("phong 2.5tr tro len", 2_500_000, None),
    ("phòng ít nhất 2,5 triệu", 2_500_000, None),
    ("phòng 2,5 triệu trở xuống", None, 2_500_000),
    ("Phòng 2tr5", None, 2_500_000),
    ("Phòng dưới 2,75tr", None, 2_750_000),
    ("Phòng trên 2,5 triệu", 2_500_000, None),
    ("Từ 2,5 đến 3,5 triệu", 2_500_000, 3_500_000),
    ("2,5 triệu - 3,75 triệu", 2_500_000, 3_750_000),
    ("Phòng Quận 1, 5 triệu", None, 5_000_000),
])
def test_parses_decimal_prices(query, minimum, maximum):
    from app.services.nlp_service import nlp_service
    parsed = nlp_service.parse_query(query)
    assert parsed.originalQuery == query
    assert parsed.minPrice == parsed.filters.min_price == minimum
    assert parsed.maxPrice == parsed.filters.max_price == maximum


@pytest.mark.asyncio
async def test_nlp_parse_prompt_sample_query(auth_headers):
    """Kiểm tra đúng câu query mẫu trong prompt:
    'tìm phòng dưới 3 triệu gần quận 1 có chỗ để xe, ban công'
    """
    payload = {"query": "tìm phòng dưới 3 triệu gần quận 1 có chỗ để xe, ban công"}
    async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as ac:
        response = await ac.post("/ai/nlp/parse-query", json=payload, headers=auth_headers)

    assert response.status_code == 200
    data = response.json()
    assert data["success"] is True
    assert data["district"] == "Quận 1"
    assert data["maxPrice"] == 3000000.0
    assert data["minPrice"] is None
    assert "chỗ để xe" in data["detectedAmenities"]
    assert "ban công" in data["detectedAmenities"]
    assert data["amenityIds"] == []  # The IDs belong to the backend's current catalog.
    assert data["confidence"] >= 0.80

    # Kiểm tra object filters
    assert data["filters"]["max_price"] == 3000000.0
    assert data["filters"]["district"] == "Quận 1"
    assert "chỗ để xe" in data["filters"]["amenities"]


@pytest.mark.parametrize(("query", "required", "excluded"), [
    ("phòng không cần máy lạnh", [], []),
    ("phong ko can dieu hoa, co wifi", ["wifi miễn phí"], []),
    ("phòng k có máy lạnh", [], ["máy lạnh"]),
    ("phong ko co dieu hoa", [], ["máy lạnh"]),
    ("phòng không   có điều hoà", [], ["máy lạnh"]),
    ("phòng không máy lạnh", [], ["máy lạnh"]),
    ("phòng có wifi, k có máy lạnh", ["wifi miễn phí"], ["máy lạnh"]),
    ("không có điều hòa và máy giặt, có ban công", ["ban công"], ["máy lạnh", "máy giặt"]),
    ("phòng có máy lạnh không?", ["máy lạnh"], []),
    ("phòng không chung chủ", ["giờ giấc tự do"], []),
])
def test_amenity_negation(query, required, excluded):
    from app.services.nlp_service import nlp_service
    parsed = nlp_service.parse_query(query)
    assert parsed.detectedAmenities == parsed.filters.amenities == required
    assert parsed.excludedAmenities == parsed.filters.excluded_amenities == excluded


@pytest.mark.asyncio
async def test_nlp_parse_price_range_and_area(auth_headers):
    """Kiểm tra trích xuất khoảng giá và diện tích:
    'thuê phòng trọ từ 3 đến 5 triệu diện tích trên 25m2 ở Bình Thạnh có gác lửng'
    """
    payload = {"query": "thuê phòng trọ từ 3 đến 5 triệu diện tích trên 25m2 ở Bình Thạnh có gác lửng"}
    async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as ac:
        response = await ac.post("/ai/nlp/parse-query", json=payload, headers=auth_headers)

    assert response.status_code == 200
    data = response.json()
    assert data["district"] == "Bình Thạnh"
    assert data["minPrice"] == 3000000.0
    assert data["maxPrice"] == 5000000.0
    assert data["minArea"] == 25.0
    assert "gác lửng" in data["detectedAmenities"]
    assert data["keyword"] == "phòng trọ"


@pytest.mark.asyncio
async def test_nlp_parse_colloquial_vietnamese(auth_headers):
    """Kiểm tra tiếng Việt khẩu ngữ: 'studio q7 tầm 4 củ có máy lạnh, nuôi mèo được'"""
    payload = {"query": "tìm studio q7 tầm 4 củ có máy lạnh, nuôi mèo được"}
    async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as ac:
        response = await ac.post("/ai/nlp/parse-query", json=payload, headers=auth_headers)

    assert response.status_code == 200
    data = response.json()
    assert data["district"] == "Quận 7"
    assert data["maxPrice"] == 4000000.0
    assert "máy lạnh" in data["detectedAmenities"]
    assert "cho nuôi thú cưng" in data["detectedAmenities"]
    assert data["keyword"] == "studio"


@pytest.mark.asyncio
async def test_nlp_parse_ambiguous_query(auth_headers):
    """Kiểm tra câu tìm kiếm mơ hồ -> confidence thấp"""
    payload = {"query": "cần tìm phòng"}
    async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as ac:
        response = await ac.post("/ai/nlp/parse-query", json=payload, headers=auth_headers)

    assert response.status_code == 200
    data = response.json()
    assert data["district"] is None
    assert data["maxPrice"] is None
    assert data["confidence"] <= 0.50


def test_alternative_districts_and_amenities_stay_grouped():
    from app.services.nlp_service import nlp_service
    parsed = nlp_service.parse_query("phòng Quận 1 hoặc Quận 3 có wifi hoặc máy lạnh và ban công")
    assert parsed.districts == parsed.filters.districts == ["Quận 1", "Quận 3"]
    assert parsed.amenityGroups == parsed.filters.amenity_groups == [["wifi miễn phí", "máy lạnh"]]
    assert parsed.detectedAmenities == ["ban công"]


@pytest.mark.parametrize("text,expected", [
    ("Tìm phòng không quá 3.250.000đ, từ 18m² đến 27m²", (None, 3250000, 18, 27)),
    ("Dưới 2,850,000 VND, 20-35 mét vuông", (None, 2850000, 20, 35)),
    ("Từ 2750k trở lên, không quá 32 m2", (2750000, None, None, 32)),
    ("950k - 1500k", (950000, 1500000, None, None)),
    ("Từ 20,5 m² đến 30,5 m²", (None, None, 20.5, 30.5)),
])
def test_budget_and_area_units(text, expected):
    from app.services.nlp_service import nlp_service
    result = nlp_service.parse_query(text)
    assert (result.minPrice, result.maxPrice, result.minArea, result.maxArea) == expected


@pytest.mark.parametrize("text,expected", [
    ("Phòng Q7 - 3 triệu, 24m²", (None, 3_000_000, 24, None)),
    ("Quận 10 – 24 m², 2 triệu 500 nghìn", (None, 2_500_000, 24, None)),
    ("Phòng Q. 07 - 25m² giá 3.500.000/tháng", (None, 3_500_000, 25, None)),
    ("Phòng 3tr 25 m2", (None, 3_000_000, 25, None)),
    ("Phòng 3 triệu 2 người ở", (None, 3_000_000, None, None)),
    ("Phòng Q7 dưới 3.000.000", (None, 3_000_000, None, None)),
    ("Q7 từ 2.800.000 đến 3.200.000", (2_800_000, 3_200_000, None, None)),
    ("Q7 từ 2.800.000 VND đến 3.200.000đ", (2_800_000, 3_200_000, None, None)),
    ("Phòng 3tr5 25m² trở xuống", (None, 3_500_000, None, 25)),
    ("Từ 2 triệu, tối đa 4 triệu, ít nhất 20m² và dưới 35m²", (2_000_000, 4_000_000, 20, 35)),
    ("2tr500k đến 3 triệu rưỡi, 18–23 m²", (2_500_000, 3_500_000, 18, 23)),
    ("Từ 2tr2 đến 3tr8, không quá 25 m²", (2_200_000, 3_800_000, None, 25)),
])
def test_numeric_filters_do_not_borrow_numbers_from_other_fields(text, expected):
    from app.services.nlp_service import nlp_service
    parsed = nlp_service.parse_query(text)
    assert (parsed.minPrice, parsed.maxPrice, parsed.minArea, parsed.maxArea) == expected


def test_window_and_balcony_are_different_amenities():
    from app.services.nlp_service import nlp_service
    parsed = nlp_service.parse_query("Phòng có cửa sổ hoặc ban công, không có nội thất")
    assert parsed.amenityGroups == [["cửa sổ", "ban công"]]
    assert parsed.excludedAmenities == ["nội thất"]
