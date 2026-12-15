package com.phongtro.backend.service.parser;

import com.phongtro.backend.dto.response.ParsedQueryResponse;
import com.phongtro.backend.entity.Amenity;
import com.phongtro.backend.exception.AppException;
import com.phongtro.backend.repository.AmenityRepository;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;
import org.mockito.InjectMocks;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;

import java.util.List;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.Mockito.when;

@ExtendWith(MockitoExtension.class)
class RuleBasedQueryParserTest {

    @Mock
    private AmenityRepository amenityRepository;

    @InjectMocks
    private RuleBasedQueryParser parser;

    @BeforeEach
    void setUp() {
        Amenity a1 = Amenity.builder().id(1L).name("Điều hòa nhiệt độ").build();
        Amenity a2 = Amenity.builder().id(2L).name("Bình nóng lạnh").build();
        Amenity a3 = Amenity.builder().id(3L).name("Máy giặt chung").build();
        Amenity a4 = Amenity.builder().id(4L).name("Vệ sinh khép kín").build();
        Amenity a5 = Amenity.builder().id(5L).name("Ban công thoáng mát").build();

        org.mockito.Mockito.lenient().when(amenityRepository.findAll()).thenReturn(List.of(a1, a2, a3, a4, a5));
    }

    @ParameterizedTest
    @ValueSource(strings = {"2,5 triệu trở lên", "ít nhất 2.5 triệu", "phong 2,5tr tro len"})
    void minimumBudgetHasNoCeiling(String query) {
        var result = parser.parse(query);
        assertEquals(2500000d, result.getMinPrice());
        assertNull(result.getMaxPrice());
    }

    @Test void distinguishesAreaFromMoneyAcrossUnits() {
        var separated = parser.parse("Tìm phòng tối đa 3.250.000 đồng, từ 18m² đến 27m²");
        assertEquals(3_250_000d, separated.getMaxPrice());
        assertNull(separated.getMinPrice());
        assertEquals(18d, separated.getMinArea());
        assertEquals(27d, separated.getMaxArea());
        var lower = parser.parse("Phòng từ 2750k trở lên, không quá 32 m2");
        assertEquals(2_750_000d, lower.getMinPrice());
        assertNull(lower.getMaxPrice());
        assertEquals(32d, lower.getMaxArea());
        assertNull(parser.parse("Phòng 20-30m²").getMaxPrice());
    }

    @Test void alternativesAndOptionalAmenities() {
        var parsed = parser.parse("phòng Quận 1 hoặc Quận 3 có máy lạnh hoặc ban công, không cần máy giặt");
        assertEquals(List.of("Quận 1", "Quận 3"), parsed.getDistricts());
        assertEquals(List.of(List.of(1L, 5L)), parsed.getAmenityIdGroups());
        assertTrue(parsed.getAmenityIds().isEmpty());
        assertTrue(parsed.getExcludedAmenityIds().isEmpty());
        assertEquals(2500000d, parser.parse("2,5 triệu trở xuống").getMaxPrice());
    }

    @Test void oldCatalogNamesKeepTheirIdAfterRenaming() {
        when(amenityRepository.findAll()).thenReturn(List.of(Amenity.builder().id(12L).name("Máy sấy mới")
                .aliases(new String[] {"Máy sấy riêng"}).build()));
        assertEquals(List.of(12L), parser.parse("có máy sấy mới").getAmenityIds());
        assertEquals(List.of(12L), parser.parse("không có máy sấy riêng").getExcludedAmenityIds());
    }

    @Test
    void numberedDistrictsRemainDistinctWhenAiIsOffline() {
        assertEquals("Quận 1", parser.parse("Tìm phòng Q. 01").getDistrict());
        assertEquals("Quận 10", parser.parse("Tìm phòng q10").getDistrict());
        assertEquals("Quận 12", parser.parse("Tìm phòng Quận 12").getDistrict());
        assertNull(parser.parse("Tìm phòng Quận 123").getDistrict());
    }

    @Test void budgetsAndSizesKeepTheirOwnNumbersWithoutAi() {
        var first = parser.parse("Tìm phòng Q7 - 3tr 25 m²");
        assertEquals("Quận 7", first.getDistrict());
        assertNull(first.getMinPrice());
        assertEquals(3_000_000d, first.getMaxPrice());
        assertEquals(25d, first.getMinArea());
        var second = parser.parse("Quận 10 – 24m² trở xuống giá 2 triệu 500 nghìn");
        assertNull(second.getMinArea());
        assertEquals(24d, second.getMaxArea());
        assertEquals(2_500_000d, second.getMaxPrice());
        var limits = parser.parse("Từ 2 triệu, tối đa 4 triệu, ít nhất 20 m² và dưới 35 m²");
        assertEquals(2_000_000d, limits.getMinPrice());
        assertEquals(4_000_000d, limits.getMaxPrice());
        assertEquals(20d, limits.getMinArea());
        assertEquals(35d, limits.getMaxArea());
        assertEquals(3_500_000d, parser.parse("Q. 07 - 25m² giá 3.500.000/tháng").getMaxPrice());
        assertEquals(3_000_000d, parser.parse("Phòng 3tr 2 người 1 xe").getMaxPrice());
        assertEquals(3_200_000d, parser.parse("Phòng 3tr2 cho 2 người").getMaxPrice());
        var grouped = parser.parse("Q7 từ 2.800.000 đến 3.200.000");
        assertEquals(2_800_000d, grouped.getMinPrice());
        assertEquals(3_200_000d, grouped.getMaxPrice());
    }

    @Test void windowIsNotABalconyAndOnlySupportedAlternativesCanMatch() {
        assertThrows(AppException.class, () -> parser.parse("phòng có cửa sổ"));
        var options = parser.parse("phòng có cửa sổ hoặc ban công");
        assertEquals(List.of(List.of(5L)), options.getAmenityIdGroups());
        when(amenityRepository.findAll()).thenReturn(List.of(
                Amenity.builder().id(5L).name("Ban công thoáng mát").build(),
                Amenity.builder().id(6L).name("Cửa sổ").build()));
        assertEquals(List.of(6L), parser.parse("phòng có cửa sổ").getAmenityIds());
        assertEquals(List.of(5L), parser.parse("có ban công, bỏ yêu cầu cửa sổ").getAmenityIds());
    }

    @Test
    void resolvesNlpLabelsUsingCurrentCatalogAndRejectsUnknownAmenities() {
        when(amenityRepository.findAll()).thenReturn(List.of(
                Amenity.builder().id(31L).name("Wifi tốc độ cao").build(),
                Amenity.builder().id(17L).name("Điều hòa nhiệt độ").build(),
                Amenity.builder().id(52L).name("Ban công thoáng mát").build(),
                Amenity.builder().id(45L).name("Chỗ để xe miễn phí").build()));
        assertEquals(List.of(17L, 31L, 52L, 45L), parser.resolveAmenityIds(
                List.of("máy lạnh", "wifi miễn phí", "ban công", "chỗ để xe", "wifi")));
        assertThrows(AppException.class, () -> parser.resolveAmenityIds(List.of("wifi", "thang máy")));
    }

    @ParameterizedTest
    @ValueSource(strings = {"phòng k có máy lạnh", "phong ko co dieu hoa", "phòng không có điều hoà",
            "phòng không máy lạnh", "phòng k   có  máy lạnh"})
    void negatedCoolingIsExcludedWhenAiIsOffline(String query) {
        var parsed = parser.parse(query);
        assertTrue(parsed.getDetectedAmenities().isEmpty());
        assertTrue(parsed.getAmenityIds().isEmpty());
        assertEquals(List.of("Điều hòa nhiệt độ"), parsed.getExcludedAmenities());
        assertEquals(List.of(1L), parsed.getExcludedAmenityIds());
    }

    @Test
    void keepsRequiredAndExcludedAmenitiesSeparate() {
        var parsed = parser.parse("không có điều hòa và máy giặt, có ban công");
        assertEquals(List.of(5L), parsed.getAmenityIds());
        assertEquals(List.of(1L, 3L), parsed.getExcludedAmenityIds());
        assertEquals(List.of(1L), parser.parse("phòng có máy lạnh không?").getAmenityIds());
    }

    @Test
    @DisplayName("Parse câu truy vấn có quận, giá trần, và nhiều tiện ích")
    void parse_QueryWithDistrictPriceAmenities() {
        String query = "tìm phòng trọ khép kín ở Bình Thạnh dưới 4 triệu có điều hòa và máy giặt";
        ParsedQueryResponse response = parser.parse(query);

        assertNotNull(response);
        assertEquals("Bình Thạnh", response.getDistrict());
        assertEquals(4000000.0, response.getMaxPrice());
        assertNull(response.getMinPrice());
        assertTrue(response.getDetectedAmenities().contains("Vệ sinh khép kín"));
        assertTrue(response.getDetectedAmenities().contains("Điều hòa nhiệt độ"));
        assertTrue(response.getDetectedAmenities().contains("Máy giặt chung"));
        assertEquals(3, response.getAmenityIds().size());
    }

    @Test
    @DisplayName("Parse câu truy vấn khoảng giá 'từ X đến Y tr' và diện tích")
    void parse_QueryWithPriceRangeAndArea() {
        String query = "cần thuê phòng từ 2.5 đến 3.5 tr ở Quận 1 trên 25m2";
        ParsedQueryResponse response = parser.parse(query);

        assertNotNull(response);
        assertEquals("Quận 1", response.getDistrict());
        assertEquals(2500000.0, response.getMinPrice());
        assertEquals(3500000.0, response.getMaxPrice());
        assertEquals(25.0, response.getMinArea());
    }

    @ParameterizedTest
    @ValueSource(strings = {"Phòng giá 2,5 triệu", "Phòng giá 2.5 triệu", "Phòng 2,5tr", "Phòng 2tr5"})
    void usesSinglePriceAsBudgetWhenAiIsOffline(String query) {
        ParsedQueryResponse result = parser.parse(query);
        assertEquals(query, result.getOriginalQuery());
        assertNull(result.getMinPrice());
        assertEquals(2_500_000.0, result.getMaxPrice());
    }

    @Test
    void parsesDecimalPriceBoundsWhenAiIsOffline() {
        assertEquals(2_750_000.0, parser.parse("Phòng dưới 2,75tr").getMaxPrice());
        assertEquals(2_500_000.0, parser.parse("Phòng trên 2,5 triệu").getMinPrice());
        assertEquals(5_000_000.0, parser.parse("Phòng Quận 1, 5 triệu").getMaxPrice());
        ParsedQueryResponse range = parser.parse("Từ 2,5 triệu đến 3,75 triệu");
        assertEquals(2_500_000.0, range.getMinPrice());
        assertEquals(3_750_000.0, range.getMaxPrice());
    }

    @Test
    @DisplayName("Parse câu truy vấn dạng giá 'tầm X triệu', từ khóa studio và alias quận q3")
    void parse_QueryWithApproxPriceAndKeyword() {
        String query = "phòng trọ studio q3 tầm 5 triệu có ban công";
        ParsedQueryResponse response = parser.parse(query);

        assertNotNull(response);
        assertEquals("Quận 3", response.getDistrict());
        assertEquals("studio", response.getKeyword());
        assertEquals(4500000.0, response.getMinPrice());
        assertEquals(5500000.0, response.getMaxPrice());
        assertTrue(response.getDetectedAmenities().contains("Ban công thoáng mát"));
    }
}
