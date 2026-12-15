package com.phongtro.backend.mapper;

import com.phongtro.backend.dto.response.RoomSummaryResponse;
import com.phongtro.backend.dto.request.CreateRoomRequest;
import com.phongtro.backend.dto.request.UpdateRoomRequest;
import com.phongtro.backend.entity.Room;
import com.phongtro.backend.entity.RoomImage;
import org.junit.jupiter.api.Test;

import java.util.List;
import java.util.UUID;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNull;

class RoomMapperTest {

    private final RoomMapper mapper = new RoomMapper(new UserMapper());

    @Test
    void changingAddressWithoutCoordinatesDiscardsStaleLocation() {
        var request = CreateRoomRequest.builder().title("Phòng").address("123 Điện Biên Phủ")
                .district("Bình Thạnh").latitude(10.8).longitude(106.7).build();
        Room room = mapper.toEntity(request, null);
        mapper.updateEntity(room, UpdateRoomRequest.builder().title("Tin mới").address("123 Điện Biên Phủ").build());
        assertEquals(10.8, mapper.toRoomResponse(room).getLatitude());
        assertEquals(106.7, mapper.toRoomSummaryResponse(room).getLongitude());
        mapper.updateEntity(room, UpdateRoomRequest.builder().ward("Phường 25").build());
        assertNull(room.getLatitude());
        assertNull(room.getLongitude());
    }

    @Test
    void roomDetailDoesNotRepeatGalleryImagesWhenAmenitiesMultiplyFetchRows() {
        UUID firstId = UUID.randomUUID();
        UUID secondId = UUID.randomUUID();
        RoomImage primary = RoomImage.builder().id(firstId).imageUrl("https://example.com/room.jpg").isPrimary(true).build();
        // Distinct records may legitimately share a URL; preserve their IDs and order.
        RoomImage second = RoomImage.builder().id(secondId).imageUrl(primary.getImageUrl()).build();
        Room room = Room.builder().images(List.of(primary, primary, second, second)).build();

        var images = mapper.toRoomResponse(room).getImages();

        assertEquals(List.of(firstId, secondId), images.stream().map(image -> image.getId()).toList());
        assertEquals(true, images.get(0).isPrimary());
    }

    @Test
    void roomSummaryIncludesCompleteAddressAndCoordinates() {
        Room room = Room.builder()
                .address("18 Ngõ 175 Cầu Giấy")
                .ward("Dịch Vọng")
                .district("Cầu Giấy")
                .city("Hà Nội")
                .latitude(21.0365)
                .longitude(105.7913)
                .build();

        RoomSummaryResponse summary = mapper.toRoomSummaryResponse(room);

        assertEquals(room.getAddress(), summary.getAddress());
        assertEquals(room.getWard(), summary.getWard());
        assertEquals(room.getDistrict(), summary.getDistrict());
        assertEquals(room.getCity(), summary.getCity());
        assertEquals(room.getLatitude(), summary.getLatitude());
        assertEquals(room.getLongitude(), summary.getLongitude());
    }

    @Test
    void roomSummaryPreservesMissingOptionalLocationFields() {
        Room room = Room.builder().address("18 Cầu Giấy").district("Cầu Giấy").build();

        RoomSummaryResponse summary = mapper.toRoomSummaryResponse(room);

        assertEquals(room.getAddress(), summary.getAddress());
        assertNull(summary.getWard());
        assertNull(summary.getLatitude());
        assertNull(summary.getLongitude());
    }
}
