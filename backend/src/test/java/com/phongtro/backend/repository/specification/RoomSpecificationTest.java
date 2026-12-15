package com.phongtro.backend.repository.specification;

import org.junit.jupiter.api.Test;
import java.util.List;
import static org.junit.jupiter.api.Assertions.*;

class RoomSpecificationTest {
    @Test void districtOneCannotMatchTenElevenOrTwelve() {
        for (String alias : List.of("Quận 1", " Q.1 ", "q1", "Quan 01")) {
            var names = RoomSpecification.districtNames(alias);
            assertTrue(names.contains("quận 1"));
            assertTrue(names.contains("q.1"));
            assertFalse(names.contains("quận 10"));
            assertFalse(names.contains("quận 11"));
            assertFalse(names.contains("quận 12"));
        }
        assertFalse(RoomSpecification.districtNames("Q10").contains("quận 1"));
    }

    @Test void namedDistrictsMatchWholeNamesWithOrWithoutAdministrativePrefix() {
        var names = RoomSpecification.districtNames("Quận Bình Thạnh");
        assertTrue(names.contains("bình thạnh"));
        assertFalse(names.contains("bình"));
        assertTrue(RoomSpecification.districtNames("Thủ Đức").contains("tp. thủ đức"));
    }
}
