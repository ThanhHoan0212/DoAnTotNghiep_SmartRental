package com.phongtro.backend.service;

import com.phongtro.backend.dto.request.CreateRoomRequest;
import com.phongtro.backend.dto.request.UpdateRoomRequest;
import com.phongtro.backend.dto.response.RoomRentalPeriod;
import com.phongtro.backend.dto.response.RoomResponse;
import com.phongtro.backend.dto.response.RoomSummaryResponse;
import com.phongtro.backend.entity.*;
import com.phongtro.backend.exception.AppException;
import com.phongtro.backend.exception.ErrorCode;
import com.phongtro.backend.mapper.RoomMapper;
import com.phongtro.backend.repository.AmenityRepository;
import com.phongtro.backend.repository.ContractRepository;
import com.phongtro.backend.repository.RoomRepository;
import com.phongtro.backend.repository.UserRepository;
import com.phongtro.backend.service.impl.RoomServiceImpl;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.InjectMocks;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.data.domain.PageImpl;
import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.domain.Specification;

import java.time.Instant;
import java.time.LocalDate;
import java.util.*;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.*;

@ExtendWith(MockitoExtension.class)
class RoomServiceTest {

    @Mock
    private RoomRepository roomRepository;

    @Mock
    private UserRepository userRepository;

    @Mock
    private AmenityRepository amenityRepository;

    @Mock
    private RoomMapper roomMapper;

    @Mock
    private ContractRepository contractRepository;

    @Mock
    private com.phongtro.backend.client.AiServiceClient aiServiceClient;

    @Mock
    private RoomModerationService moderationService;

    @InjectMocks
    private RoomServiceImpl roomService;

    private User sampleLandlord;
    private User sampleTenant;
    private User sampleAdmin;
    private Room sampleRoom;
    private RoomResponse sampleRoomResponse;

    private RoomRentalPeriod period(UUID id) {
        return new RoomRentalPeriod(id, LocalDate.parse("2026-09-01"), LocalDate.parse("2027-09-01"),
                LocalDate.parse("2027-02-03"), Instant.parse("2026-08-20T20:00:00Z"));
    }

    @Test
    void adminLoadsOnlyRentedPeriodsInOneQueryAndKeepsPageOrder() {
        Room other = Room.builder().id(UUID.randomUUID()).status(RoomStatus.RENTED).build();
        Room reserved = Room.builder().id(UUID.randomUUID()).status(RoomStatus.RESERVED).build();
        sampleRoom.setStatus(RoomStatus.RENTED);
        when(roomRepository.findAll(any(Specification.class), any(Pageable.class)))
                .thenReturn(new PageImpl<>(List.of(sampleRoom, reserved, other)));
        when(roomMapper.toRoomSummaryResponse(any())).thenAnswer(invocation -> {
            Room room = invocation.getArgument(0);
            return RoomSummaryResponse.builder().id(room.getId()).status(room.getStatus()).build();
        });
        var rentedIds = Set.of(sampleRoom.getId(), other.getId());
        when(contractRepository.findActiveRentalPeriods(rentedIds))
                .thenReturn(List.of(period(other.getId()), period(sampleRoom.getId())));

        var rows = roomService.getAllRoomsForAdmin(0, 10, null, null).getContent();
        assertEquals(period(sampleRoom.getId()), rows.get(0).getRentalPeriod());
        assertNull(rows.get(1).getRentalPeriod());
        assertEquals(period(other.getId()), rows.get(2).getRentalPeriod());
        verify(contractRepository).findActiveRentalPeriods(rentedIds);
        verifyNoMoreInteractions(contractRepository);
    }

    @Test
    void noContractLookupForPendingRooms() {
        when(roomRepository.findAll(any(Specification.class), any(Pageable.class)))
                .thenReturn(new PageImpl<>(List.of(sampleRoom)));
        when(roomMapper.toRoomSummaryResponse(sampleRoom))
                .thenReturn(RoomSummaryResponse.builder().status(RoomStatus.PENDING).build());
        assertNull(roomService.getAllRoomsForAdmin(0, 10, RoomStatus.PENDING, null)
                .getContent().get(0).getRentalPeriod());
        verifyNoInteractions(contractRepository);
    }

    @Test
    void onlyAdminDetailIncludesTheActiveRentalPeriod() {
        UUID id = sampleRoom.getId();
        sampleRoom.setStatus(RoomStatus.RENTED);
        when(roomRepository.findByIdWithDetails(id)).thenReturn(Optional.of(sampleRoom));
        when(roomMapper.toRoomResponse(sampleRoom)).thenAnswer(invocation ->
                RoomResponse.builder().id(id).status(RoomStatus.RENTED).build());
        when(contractRepository.findActiveRentalPeriods(List.of(id))).thenReturn(List.of(period(id)));
        assertNull(roomService.getRoomDetail(id, null).getRentalPeriod());
        assertNull(roomService.getRoomDetail(id, sampleTenant.getEmail()).getRentalPeriod());
        assertEquals(period(id), roomService.getRoomDetailForAdmin(id, sampleAdmin.getEmail()).getRentalPeriod());
        verify(contractRepository).findActiveRentalPeriods(List.of(id));
    }

    @Test
    void rejectIncompleteOrInvalidCoordinates() {
        String email = sampleLandlord.getEmail();
        when(userRepository.findByEmail(email)).thenReturn(Optional.of(sampleLandlord));
        when(roomRepository.findByIdForUpdate(sampleRoom.getId())).thenReturn(Optional.of(sampleRoom));
        for (var coordinates : new Double[][]{{10.8, null}, {null, 106.7}, {91.0, 106.7}, {10.8, -181.0}, {Double.NaN, 0.0}}) {
            var create = CreateRoomRequest.builder().latitude(coordinates[0]).longitude(coordinates[1]).build();
            assertThrows(AppException.class, () -> roomService.createRoom(create, email));
            var update = UpdateRoomRequest.builder().latitude(coordinates[0]).longitude(coordinates[1]).build();
            assertThrows(AppException.class, () -> roomService.updateRoom(sampleRoom.getId(), update, email));
        }
        verifyNoInteractions(roomMapper);
        verify(roomRepository, never()).save(any());
    }

    @BeforeEach
    void setUp() {
        UUID landlordId = UUID.randomUUID();
        sampleLandlord = User.builder()
                .id(landlordId)
                .email("landlord@phongtro.vn")
                .fullName("Chủ Nhà Nguyễn Văn B")
                .role(Role.LANDLORD)
                .status(UserStatus.ACTIVE)
                .isIdentityVerified(true)
                .build();

        sampleTenant = User.builder()
                .id(UUID.randomUUID())
                .email("tenant@phongtro.vn")
                .fullName("Người Thuê Nguyễn Văn C")
                .role(Role.TENANT)
                .status(UserStatus.ACTIVE)
                .build();

        sampleAdmin = User.builder()
                .id(UUID.randomUUID())
                .email("admin@phongtro.vn")
                .fullName("Quản Trị Viên")
                .role(Role.ADMIN)
                .status(UserStatus.ACTIVE)
                .build();

        UUID roomId = UUID.randomUUID();
        sampleRoom = Room.builder()
                .id(roomId)
                .landlord(sampleLandlord)
                .title("Phòng trọ Bình Thạnh")
                .description("Mô tả phòng trọ")
                .price(3500000.0)
                .area(25.0)
                .address("Số 123 Điện Biên Phủ")
                .district("Bình Thạnh")
                .city("Hồ Chí Minh")
                .status(RoomStatus.PENDING)
                .viewCount(10L)
                .images(new ArrayList<>())
                .amenities(new HashSet<>())
                .build();

        sampleRoomResponse = RoomResponse.builder()
                .id(roomId)
                .title("Phòng trọ Bình Thạnh")
                .price(3500000.0)
                .area(25.0)
                .district("Bình Thạnh")
                .status(RoomStatus.PENDING)
                .viewCount(10L)
                .build();
    }

    @Test
    @DisplayName("Chủ nhà đăng tin thành công - trạng thái ban đầu là PENDING")
    void createRoom_ByLandlord_Success_PendingStatus() {
        CreateRoomRequest request = CreateRoomRequest.builder()
                .title("Phòng trọ Bình Thạnh")
                .price(3500000.0)
                .area(25.0)
                .address("Số 123 Điện Biên Phủ")
                .district("Bình Thạnh")
                .build();

        when(userRepository.findByEmail(sampleLandlord.getEmail())).thenReturn(Optional.of(sampleLandlord));
        when(roomMapper.toEntity(eq(request), eq(sampleLandlord))).thenReturn(sampleRoom);
        when(roomRepository.save(any(Room.class))).thenReturn(sampleRoom);
        when(roomMapper.toRoomResponse(any(Room.class))).thenReturn(sampleRoomResponse);

        RoomResponse response = roomService.createRoom(request, sampleLandlord.getEmail());

        assertNotNull(response);
        assertEquals(RoomStatus.PENDING, sampleRoom.getStatus());
        verify(roomRepository, times(1)).save(sampleRoom);
    }

    @Test
    @DisplayName("Chủ nhà chưa eKYC đăng tin - Bị chặn lỗi EKYC_REQUIRED")
    void createRoom_WhenLandlordNotVerified_ShouldThrowEkycRequiredException() {
        sampleLandlord.setIdentityVerified(false);
        CreateRoomRequest request = CreateRoomRequest.builder()
                .title("Phòng trọ Bình Thạnh")
                .price(3500000.0)
                .area(25.0)
                .address("Số 123 Điện Biên Phủ")
                .district("Bình Thạnh")
                .build();

        when(userRepository.findByEmail(sampleLandlord.getEmail())).thenReturn(Optional.of(sampleLandlord));

        AppException ex = assertThrows(AppException.class, () ->
                roomService.createRoom(request, sampleLandlord.getEmail()));

        assertEquals(ErrorCode.EKYC_REQUIRED, ex.getErrorCode());
        verify(roomRepository, never()).save(any());
    }

    @Test
    @DisplayName("Quản trị viên đã xác thực danh tính vẫn không được đăng tin")
    void createRoom_ByVerifiedAdmin_ThrowsUnauthorizedException() {
        sampleAdmin.setIdentityVerified(true);
        CreateRoomRequest request = CreateRoomRequest.builder()
                .title("Phòng trọ Bình Thạnh")
                .price(3500000.0)
                .area(25.0)
                .address("Số 123 Điện Biên Phủ")
                .district("Bình Thạnh")
                .build();

        when(userRepository.findByEmail(sampleAdmin.getEmail())).thenReturn(Optional.of(sampleAdmin));

        AppException ex = assertThrows(AppException.class, () ->
                roomService.createRoom(request, sampleAdmin.getEmail()));

        assertEquals(ErrorCode.UNAUTHORIZED, ex.getErrorCode());
        verify(roomRepository, never()).save(any());
    }

    @Test
    @DisplayName("Người thuê phòng (TENANT) đăng tin - Ném ngoại lệ UNAUTHORIZED")
    void createRoom_ByTenant_ThrowsUnauthorizedException() {
        CreateRoomRequest request = CreateRoomRequest.builder()
                .title("Phòng trọ trái phép")
                .price(3500000.0)
                .area(25.0)
                .address("Số 10 Cầu Giấy")
                .district("Cầu Giấy")
                .build();

        when(userRepository.findByEmail(sampleTenant.getEmail())).thenReturn(Optional.of(sampleTenant));

        AppException exception = assertThrows(AppException.class,
                () -> roomService.createRoom(request, sampleTenant.getEmail()));
        assertEquals(ErrorCode.UNAUTHORIZED, exception.getErrorCode());
        verify(roomRepository, never()).save(any());
    }

    @Test
    void roomDetailIncludesOnlyTheViewersRequest() {
        var roomId = sampleRoom.getId();
        sampleRoom.setStatus(RoomStatus.APPROVED);
        var state = new com.phongtro.backend.dto.response.RentalRequestState(UUID.randomUUID(),
                com.phongtro.backend.entity.ContractStatus.PENDING, java.time.Instant.now());
        when(roomRepository.findByIdWithDetails(roomId)).thenReturn(Optional.of(sampleRoom));
        when(roomMapper.toRoomResponse(sampleRoom)).thenAnswer(invocation -> RoomResponse.builder().id(roomId).build());
        when(contractRepository.blockingRentalRequest(eq("one@test.local"), eq(roomId), any())).thenReturn(Optional.of(state));
        assertEquals(state, roomService.getRoomDetail(roomId, "one@test.local").getMyRentalRequest());
        assertNull(roomService.getRoomDetail(roomId, "two@test.local").getMyRentalRequest());
        assertNull(roomService.getRoomDetail(roomId, null).getMyRentalRequest());
        verify(contractRepository, times(2)).blockingRentalRequest(any(), eq(roomId), any());
    }

    @Test
    @DisplayName("Đọc chi tiết không tự tăng lượt xem")
    void getRoomDetail_DoesNotIncrementViewCount() {
        sampleRoom.setStatus(RoomStatus.APPROVED);
        UUID roomId = sampleRoom.getId();
        when(roomRepository.findByIdWithDetails(roomId)).thenReturn(Optional.of(sampleRoom));
        when(roomMapper.toRoomResponse(sampleRoom)).thenReturn(sampleRoomResponse);

        RoomResponse response = roomService.getRoomDetail(roomId, null);

        assertNotNull(response);
        verify(roomRepository, never()).incrementViewCount(any());
        assertEquals(10L, response.getViewCount());
        assertEquals(10L, sampleRoom.getViewCount());
    }

    @Test
    @DisplayName("Chủ sở hữu chỉnh sửa phòng trọ thành công")
    void updateRoom_ByOwner_Success() {
        UUID roomId = sampleRoom.getId();
        UpdateRoomRequest request = UpdateRoomRequest.builder()
                .title("Phòng trọ Cầu Giấy Giá Rẻ")
                .price(3200000.0)
                .build();

        when(roomRepository.findByIdForUpdate(roomId)).thenReturn(Optional.of(sampleRoom));
        when(userRepository.findByEmail(sampleLandlord.getEmail())).thenReturn(Optional.of(sampleLandlord));
        when(roomRepository.save(sampleRoom)).thenReturn(sampleRoom);
        when(roomMapper.toRoomResponse(sampleRoom)).thenReturn(sampleRoomResponse);

        RoomResponse response = roomService.updateRoom(roomId, request, sampleLandlord.getEmail());

        assertNotNull(response);
        verify(roomMapper, times(1)).updateEntity(sampleRoom, request);
        verify(roomRepository, times(1)).save(sampleRoom);
    }

    @Test
    @DisplayName("Người khác không phải chủ sở hữu cố gắng sửa tin - Ném UNAUTHORIZED")
    void updateRoom_NotOwner_ThrowsUnauthorizedException() {
        UUID roomId = sampleRoom.getId();
        UpdateRoomRequest request = UpdateRoomRequest.builder().title("Hack tin").build();

        when(roomRepository.findByIdForUpdate(roomId)).thenReturn(Optional.of(sampleRoom));
        when(userRepository.findByEmail(sampleTenant.getEmail())).thenReturn(Optional.of(sampleTenant));

        AppException exception = assertThrows(AppException.class,
                () -> roomService.updateRoom(roomId, request, sampleTenant.getEmail()));
        assertEquals(ErrorCode.UNAUTHORIZED, exception.getErrorCode());
        verify(roomRepository, never()).save(any());
    }

    @Test
    void updateRoomStatusDelegatesToModerationWorkflow() {
        var request = com.phongtro.backend.dto.request.UpdateRoomStatusRequest.builder()
                .status(RoomStatus.APPROVED).version(0L).reason("Đã xác minh thông tin").build();
        when(moderationService.decide(sampleRoom.getId(), request, sampleAdmin.getEmail())).thenReturn(sampleRoom);
        when(roomMapper.toRoomResponse(sampleRoom)).thenReturn(sampleRoomResponse);
        assertNotNull(roomService.updateRoomStatus(sampleRoom.getId(), request, sampleAdmin.getEmail()));
        verify(moderationService).decide(sampleRoom.getId(), request, sampleAdmin.getEmail());
    }

    @Test
    void deletingRoomWithChatPreservesHistory() {
        when(roomRepository.findByIdForUpdate(sampleRoom.getId())).thenReturn(Optional.of(sampleRoom));
        when(userRepository.findByEmail(sampleLandlord.getEmail())).thenReturn(Optional.of(sampleLandlord));
        when(roomRepository.hasChatHistory(sampleRoom.getId())).thenReturn(true);
        assertEquals(ErrorCode.OPERATION_NOT_ALLOWED,
                assertThrows(AppException.class, () -> roomService.deleteRoom(sampleRoom.getId(), sampleLandlord.getEmail())).getErrorCode());
        verify(roomRepository, never()).delete(any(Room.class));
    }

    @Test
    void deletingRoomWithContractPreservesHistory() {
        when(roomRepository.findByIdForUpdate(sampleRoom.getId())).thenReturn(Optional.of(sampleRoom));
        when(userRepository.findByEmail(sampleLandlord.getEmail())).thenReturn(Optional.of(sampleLandlord));
        when(contractRepository.existsByRoom(sampleRoom)).thenReturn(true);
        assertThrows(AppException.class, () -> roomService.deleteRoom(sampleRoom.getId(), sampleLandlord.getEmail()));
        verify(roomRepository, never()).delete(any(Room.class));
    }

    @Test
    void ownerCannotApproveViaContentUpdate() {
        when(roomRepository.findByIdForUpdate(sampleRoom.getId())).thenReturn(Optional.of(sampleRoom));
        when(userRepository.findByEmail(sampleLandlord.getEmail())).thenReturn(Optional.of(sampleLandlord));
        assertThrows(AppException.class, () -> roomService.updateRoom(sampleRoom.getId(),
                UpdateRoomRequest.builder().status(RoomStatus.APPROVED).build(), sampleLandlord.getEmail()));
        verify(roomRepository, never()).save(any());
    }

    @Test
    void editingAnApprovedListingAlwaysResubmitsAndReassesses() {
        sampleRoom.setStatus(RoomStatus.APPROVED);
        when(roomRepository.findByIdForUpdate(sampleRoom.getId())).thenReturn(Optional.of(sampleRoom));
        when(userRepository.findByEmail(sampleLandlord.getEmail())).thenReturn(Optional.of(sampleLandlord));
        when(roomRepository.save(sampleRoom)).thenReturn(sampleRoom);
        roomService.updateRoom(sampleRoom.getId(), UpdateRoomRequest.builder().price(900000.0).build(), sampleLandlord.getEmail());
        assertEquals(RoomStatus.PENDING, sampleRoom.getStatus());
        assertEquals(1L, sampleRoom.getModerationVersion());
        verify(moderationService).assess(sampleRoom);
        verify(moderationService).record(eq(sampleRoom), eq(sampleLandlord), eq("RESUBMITTED"), eq(RoomStatus.APPROVED), anyString());
    }

    @Test
    void guestCannotReadPendingListingOrIncrementViews() {
        when(roomRepository.findByIdWithDetails(sampleRoom.getId())).thenReturn(Optional.of(sampleRoom));
        assertThrows(AppException.class, () -> roomService.getRoomDetail(sampleRoom.getId(), null));
        verify(roomRepository, never()).incrementViewCount(any());
        verify(roomMapper, never()).toRoomResponse(any());
    }

    @Test
    void ownerCanReadPendingListingWithoutIncrementingViews() {
        when(roomRepository.findByIdWithDetails(sampleRoom.getId())).thenReturn(Optional.of(sampleRoom));
        when(userRepository.findByEmail(sampleLandlord.getEmail())).thenReturn(Optional.of(sampleLandlord));
        when(roomMapper.toRoomResponse(sampleRoom)).thenReturn(sampleRoomResponse);
        assertNotNull(roomService.getRoomDetail(sampleRoom.getId(), sampleLandlord.getEmail()));
        verify(roomRepository, never()).incrementViewCount(any());
    }
}
