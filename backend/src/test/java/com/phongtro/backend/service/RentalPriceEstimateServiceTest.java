package com.phongtro.backend.service;

import com.phongtro.backend.entity.Amenity;
import com.phongtro.backend.entity.Room;
import com.phongtro.backend.repository.RoomRepository;
import org.junit.jupiter.api.Test;

import java.util.List;
import java.util.Set;
import java.util.UUID;

import static com.phongtro.backend.service.RentalPriceEstimateService.Furnishing.*;
import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.Mockito.*;

class RentalPriceEstimateServiceTest {
    private final RoomRepository rooms = mock(RoomRepository.class);
    private final RentalPriceEstimateService service = new RentalPriceEstimateService(rooms);

    @Test
    void selectingWardFurnitureAndAmenitiesChangesTheComparableEstimate() {
        var simple = room("Phường 2", "Không nội thất", 3_000_000d, Set.of());
        var furnished = room("Phường 7", "Nội thất đầy đủ", 6_000_000d,
                Set.of(Amenity.builder().id(1L).build()));
        var excluded = room("Phường 7", "Nội thất đầy đủ", 50_000_000d, Set.of());
        when(rooms.findRentalPriceComparables("Hồ Chí Minh", "Quận 7", 15, 60))
                .thenReturn(List.of(simple, furnished, excluded));

        var result = service.estimate(new RentalPriceEstimateService.Request(
                "Hồ Chí Minh", "Quận 7", "7", 30d, FULL, Set.of(1L), excluded.getId()));
        assertEquals(6_000_000L, result.estimatedPrice());
        assertEquals(2, result.sampleCount());
        assertEquals(1, result.sameWardCount());
        assertEquals(2, result.knownFurnishingCount());
        assertEquals(1, result.amenityMatchCount());
        assertNull(result.lowPrice());
        assertEquals(List.of(furnished.getId(), simple.getId()),
                result.examples().stream().map(RentalPriceEstimateService.Example::id).toList());
        assertEquals(1, result.examples().get(0).matchedAmenities());

        var other = service.estimate(new RentalPriceEstimateService.Request(
                "Hồ Chí Minh", "Quận 7", "Phường 2", 30d, NONE, Set.of(), excluded.getId()));
        assertEquals(3_000_000L, other.estimatedPrice());
    }

    @Test
    void examplesFavorSimilarityAndShowActualAndAreaAdjustedPrices() {
        var closest = room("Phường 7", "Phòng có ban công", 5_000_000d, Set.of());
        var smaller = room("Phường 7", "Phòng có gác", 3_000_000d, Set.of());
        smaller.setArea(20d);
        var other = room("Phường 5", "Phòng", 3_000_000d, Set.of());
        var cheap = room("Phường 4", "Phòng nhỏ", 1_000_000d, Set.of());
        cheap.setArea(15d);
        when(rooms.findRentalPriceComparables("Hồ Chí Minh", "Quận 7", 15, 60))
                .thenReturn(List.of(cheap, other, smaller, closest));
        var result = service.estimate(new RentalPriceEstimateService.Request(
                "Hồ Chí Minh", "Quận 7", "7", 30d, UNKNOWN, Set.of(), null));
        assertEquals(4, result.sampleCount());
        assertEquals(3, result.examples().size());
        assertEquals(closest.getId(), result.examples().get(0).id());
        assertEquals(new RentalPriceEstimateService.Example(smaller.getId(), "Phòng có gác",
                "Phường 7", 20d, 3_000_000d, 4_500_000L, 0), result.examples().get(1));
        assertNotNull(result.lowPrice());
        assertNotNull(result.highPrice());
    }

    @Test
    void equallySimilarListingsAreNotSelectedByLowestPrice() {
        var pool = new java.util.ArrayList<Room>();
        for (int i = 0; i < 31; i++) {
            pool.add(room("Phường 7", "Phòng trọ", i < 12 ? 2_000_000d : 4_000_000d, Set.of()));
        }
        when(rooms.findRentalPriceComparables("Hồ Chí Minh", "Quận 7", 15, 60)).thenReturn(pool);
        var input = new RentalPriceEstimateService.Request("Hồ Chí Minh", "Quận 7", "7", 30d, UNKNOWN, Set.of(), null);
        var result = service.estimate(input);
        assertEquals(4_000_000L, result.estimatedPrice());
        assertEquals(31, result.sampleCount());
        assertEquals(2_000_000L, result.lowPrice());
        java.util.Collections.reverse(pool);
        assertEquals(result, service.estimate(input));
    }

    @Test
    void tiesForLastPlaceCannotOverwhelmCloserListings() {
        var pool = new java.util.ArrayList<Room>();
        for (int i = 0; i < 60; i++) {
            pool.add(i < 14 ? room("Phường 7", "Phòng", 3_000_000d, Set.of())
                    : room("Phường 8", "Phòng", 6_000_000d, Set.of()));
        }
        when(rooms.findRentalPriceComparables("Hồ Chí Minh", "Quận 7", 15, 60)).thenReturn(pool);
        var result = service.estimate(new RentalPriceEstimateService.Request(
                "Hồ Chí Minh", "Quận 7", "7", 30d, UNKNOWN, Set.of(), null));
        assertEquals(3_000_000L, result.estimatedPrice());
        assertEquals(14, result.sameWardCount());
    }

    @Test
    void returnsNoEstimateWhenThereAreNoComparableListings() {
        var result = service.estimate(new RentalPriceEstimateService.Request(
                "Hồ Chí Minh", "Quận 7", null, 30d, UNKNOWN, Set.of(), null));
        assertNull(result.estimatedPrice());
        assertEquals(0, result.sampleCount());
        assertTrue(result.examples().isEmpty());
    }

    private static Room room(String ward, String title, double price, Set<Amenity> amenities) {
        return Room.builder().id(UUID.randomUUID()).ward(ward).title(title)
                .price(price).area(30d).amenities(amenities).build();
    }
}
