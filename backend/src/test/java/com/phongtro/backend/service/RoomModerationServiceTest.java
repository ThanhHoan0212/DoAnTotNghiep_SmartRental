package com.phongtro.backend.service;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.phongtro.backend.client.AiServiceClient;
import com.phongtro.backend.dto.ai.FraudCheckResponse;
import com.phongtro.backend.dto.ai.FraudReference;
import com.phongtro.backend.dto.request.UpdateRoomStatusRequest;
import com.phongtro.backend.entity.*;
import com.phongtro.backend.exception.AppException;
import com.phongtro.backend.repository.*;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.*;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.dao.OptimisticLockingFailureException;
import java.util.*;
import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.*;
import static org.mockito.Mockito.*;

@ExtendWith(MockitoExtension.class)
class RoomModerationServiceTest {
    @Mock RoomRepository rooms;
    @Mock UserRepository users;
    @Mock RoomModerationHistoryRepository history;
    @Mock ContractRepository contracts;
    @Mock AiServiceClient ai;
    @Mock NotificationService notifications;
    @Spy ObjectMapper json = new ObjectMapper();
    @InjectMocks RoomModerationService service;
    User owner, admin;
    Room room;

    @BeforeEach void setup() {
        owner = User.builder().id(UUID.randomUUID()).email("owner@test.local").fullName("Chủ trọ").role(Role.LANDLORD).build();
        admin = User.builder().id(UUID.randomUUID()).email("admin@test.local").fullName("Quản trị viên").role(Role.ADMIN).build();
        room = Room.builder().id(UUID.randomUUID()).landlord(owner).title("Phòng kiểm thử")
                .description("Mô tả phòng kiểm thử đầy đủ").price(3500000.).area(25.).district("Quận 7").address("Địa chỉ mẫu").build();
        lenient().when(users.findByEmail(admin.getEmail())).thenReturn(Optional.of(admin));
        lenient().when(users.findByEmail(owner.getEmail())).thenReturn(Optional.of(owner));
        lenient().when(rooms.findByIdForUpdate(room.getId())).thenReturn(Optional.of(room));
        lenient().when(rooms.findById(room.getId())).thenReturn(Optional.of(room));
    }
    UpdateRoomStatusRequest decision(RoomStatus status, long version, String reason) {
        return UpdateRoomStatusRequest.builder().status(status).version(version).reason(reason).build();
    }
    @Test void unavailableAiDoesNotCreateAScoreOrApprove() {
        room.setAiReviewJson("stale previous score");
        when(ai.checkListingFraud(any())).thenReturn(Optional.empty());
        service.assess(room);
        assertEquals("UNAVAILABLE", room.getAiReviewStatus());
        assertNull(room.getAiReviewJson());
        assertNotNull(room.getAiCheckedAt());
        assertEquals(RoomStatus.PENDING, room.getStatus());
    }
    @Test void validAiIsSavedAsSnapshotWithoutAutomaticDecision() throws Exception {
        room.addImage(RoomImage.builder().imageUrl("https://example.com/real-listing-photo.jpg").build());
        var result = FraudCheckResponse.builder().fraudScore(.88).riskLevel("HIGH").isFraud(true).reasons(List.of("Cần kiểm tra giá")).build();
        when(ai.checkListingFraud(any())).thenReturn(Optional.of(result));
        service.assess(room);
        assertEquals("CHECKED", room.getAiReviewStatus());
        assertEquals(.88, json.readValue(room.getAiReviewJson(), FraudCheckResponse.class).getFraudScore());
        assertEquals(RoomStatus.PENDING, room.getStatus());
        verify(ai).checkListingFraud(argThat(req -> room.getAddress().equals(req.getAddress())
                && req.getImageUrls().equals(List.of("https://example.com/real-listing-photo.jpg"))));
    }
    @Test void recheckExcludesItselfAndReadsCurrentPublicContent() {
        var self = new FraudReference(room.getId(), room.getTitle(), room.getDescription());
        var other = new FraudReference(UUID.randomUUID(), "Tin đã duyệt", "Phòng ở Gò Vấp");
        when(rooms.findFraudReferences(Set.of(RoomStatus.APPROVED, RoomStatus.RESERVED, RoomStatus.RENTED)))
                .thenReturn(List.of(self, other)).thenReturn(List.of(self));
        service.assess(room);
        verify(ai).checkListingFraud(argThat(req -> room.getId().equals(req.getRoomId())
                && req.getReferenceListings().equals(List.of(other))));
        service.assess(room);
        verify(ai).checkListingFraud(argThat(req -> req.getReferenceListings().isEmpty()));
    }
    @Test void invalidLegacyScoreIsNotDisplayedAsLowRisk() {
        when(ai.checkListingFraud(any())).thenReturn(Optional.of(FraudCheckResponse.builder().fraudScore(10.).riskLevel("low").build()));
        service.assess(room);
        assertEquals("UNAVAILABLE", room.getAiReviewStatus());
        assertNull(room.getAiReviewJson());
    }
    @Test void approvalChecksAgainAndStopsForNewlyPublishedDuplicate() {
        var duplicate = FraudCheckResponse.builder().fraudScore(.9).riskLevel("HIGH")
                .details(java.util.Map.of("duplicate_analysis", java.util.Map.of(
                        "duplicate_score", 1., "matched_listing_id", "first-room"))).build();
        when(ai.checkListingFraud(any())).thenReturn(Optional.of(duplicate));
        assertThrows(AppException.class, () -> service.decide(room.getId(),
                decision(RoomStatus.APPROVED, 0, "Đã kiểm tra hồ sơ"), admin.getEmail()));
        verify(rooms).lockPublication();
        verify(rooms, never()).save(any());
        assertEquals(RoomStatus.PENDING, room.getStatus());
        assertEquals(0, room.getModerationVersion());
    }

    @Test void decisionSavesActorReasonAiSnapshotAndNotification() {
        room.setAiReviewStatus("UNAVAILABLE");
        assertSame(room, service.decide(room.getId(), decision(RoomStatus.APPROVED, 0, "Đã kiểm tra địa chỉ và ảnh thực tế"), admin.getEmail()));
        assertEquals(RoomStatus.APPROVED, room.getStatus());
        assertEquals(1, room.getModerationVersion());
        var event = ArgumentCaptor.forClass(RoomModerationHistory.class);
        verify(history).save(event.capture());
        assertEquals(admin.getId(), event.getValue().getActorId());
        assertEquals(RoomStatus.PENDING, event.getValue().getFromStatus());
        assertEquals("UNAVAILABLE", event.getValue().getAiReviewStatus());
        assertEquals("Đã kiểm tra địa chỉ và ảnh thực tế", event.getValue().getReason());
        verify(notifications).sendNotification(argThat(n -> n.recipientId().equals(owner.getId()) && n.actionUrl().contains("/my-rooms?room=")));
        verify(ai).syncRoomFeature(anyMap());
    }
    @Test void staleReviewerCannotOverwriteContentOrAnotherDecision() {
        room.setModerationVersion(3);
        assertThrows(OptimisticLockingFailureException.class, () -> service.decide(room.getId(), decision(RoomStatus.APPROVED, 2, "Đã xác minh nội dung"), admin.getEmail()));
        verify(rooms, never()).save(any()); verifyNoInteractions(history, notifications);
    }
    @Test void invalidTransitionsAndBlankReasonsAreRejected() {
        assertThrows(AppException.class, () -> service.decide(room.getId(), decision(RoomStatus.RENTED, 0, "Không hợp lệ"), admin.getEmail()));
        assertThrows(AppException.class, () -> service.decide(room.getId(), decision(RoomStatus.REJECTED, 0, "     "), admin.getEmail()));
        verify(rooms, never()).save(any());
    }
    @Test void ownerCannotDecideOrRunAdminRecheck() {
        assertThrows(AppException.class, () -> service.decide(room.getId(), decision(RoomStatus.APPROVED, 0, "Tự duyệt tin"), owner.getEmail()));
        assertThrows(AppException.class, () -> service.recheck(room.getId(), 0, owner.getEmail()));
        verifyNoInteractions(ai, history, notifications);
    }
    @Test void reservedOrRentedRoomsAndActiveContractsCannotBeModerated() {
        for (RoomStatus status : List.of(RoomStatus.RESERVED, RoomStatus.RENTED)) {
            room.setStatus(status);
            assertThrows(AppException.class, () -> service.decide(room.getId(), decision(RoomStatus.APPROVED, 0, "Không được bỏ qua hợp đồng"), admin.getEmail()));
        }
        room.setStatus(RoomStatus.PENDING);
        when(contracts.existsByRoomAndStatus(room, ContractStatus.ACTIVE)).thenReturn(true);
        assertThrows(AppException.class, () -> service.decide(room.getId(), decision(RoomStatus.APPROVED, 0, "Không được bỏ qua hợp đồng"), admin.getEmail()));
        verify(rooms, never()).save(any());
    }
    @Test void auditAndAiDataArePrivateToOwnerAndAdmin() {
        User stranger = User.builder().id(UUID.randomUUID()).email("other@test.local").role(Role.LANDLORD).build();
        when(users.findByEmail(stranger.getEmail())).thenReturn(Optional.of(stranger));
        assertThrows(AppException.class, () -> service.view(room.getId(), stranger.getEmail()));
        assertEquals(room.getId(), service.view(room.getId(), owner.getEmail()).roomId());
        assertEquals(room.getId(), service.view(room.getId(), admin.getEmail()).roomId());
    }
    @Test void aiRecheckInvalidatesOpenReviewAndRetainsPendingState() {
        when(ai.checkListingFraud(any())).thenReturn(Optional.empty());
        var response = service.recheck(room.getId(), 0, admin.getEmail());
        assertEquals(1, response.version());
        assertEquals(RoomStatus.PENDING, response.status());
        assertEquals("UNAVAILABLE", response.aiStatus());
        assertThrows(OptimisticLockingFailureException.class, () -> service.decide(room.getId(), decision(RoomStatus.APPROVED, 0, "Hồ sơ cũ đã hết hiệu lực"), admin.getEmail()));
    }

    @Test void publisherSeesLatestRejectionWithNextStepInsteadOfInternalAudit() {
        room.setStatus(RoomStatus.REJECTED);
        room.setAiReviewJson("Internal snapshot must not be decoded for publisher");
        var rejected = RoomModerationHistory.builder().action("DECISION").toStatus(RoomStatus.REJECTED)
                .reason("Bổ sung ảnh rõ nét và địa chỉ cụ thể").createdAt(java.time.Instant.parse("2026-12-01T10:00:00Z")).build();
        when(history.findFirstByRoomIdAndActionNotOrderByCreatedAtDesc(room.getId(), "AI_RECHECK")).thenReturn(Optional.of(rejected));
        var response = service.view(room.getId(), owner.getEmail());
        assertEquals("Bổ sung ảnh rõ nét và địa chỉ cụ thể", response.publisherResult().reason());
        assertTrue(response.publisherResult().canEdit());
        assertFalse(response.publisherResult().canResubmit());
        assertEquals(rejected.getCreatedAt(), response.publisherResult().updatedAt());
        assertTrue(response.history().isEmpty()); assertNull(response.assessment());
        verify(history, never()).findTop50ByRoomIdOrderByCreatedAtDesc(any());
    }

    @Test void resubmissionDoesNotPresentOldRejectionAsCurrentOutcome() {
        room.setStatus(RoomStatus.PENDING);
        when(history.findFirstByRoomIdAndActionNotOrderByCreatedAtDesc(room.getId(), "AI_RECHECK"))
                .thenReturn(Optional.of(RoomModerationHistory.builder().action("DECISION")
                        .toStatus(RoomStatus.REJECTED).reason("Lý do của phiên bản cũ").build()));
        var outcome = service.view(room.getId(), owner.getEmail()).publisherResult();
        assertEquals("Tin đang chờ kiểm duyệt", outcome.title());
        assertNull(outcome.reason()); assertNull(outcome.updatedAt());
    }

    @Test void ownerHiddenAndAdminHiddenHaveDifferentInstructions() {
        room.setStatus(RoomStatus.HIDDEN);
        var event = RoomModerationHistory.builder().toStatus(RoomStatus.HIDDEN).action("OWNER_HIDDEN").build();
        when(history.findFirstByRoomIdAndActionNotOrderByCreatedAtDesc(room.getId(), "AI_RECHECK")).thenReturn(Optional.of(event));
        assertTrue(service.view(room.getId(), owner.getEmail()).publisherResult().canResubmit());
        event.setAction("DECISION"); event.setReason("Cần kiểm tra lại thông tin liên hệ");
        var outcome = service.view(room.getId(), owner.getEmail()).publisherResult();
        assertFalse(outcome.canResubmit());
        assertEquals("Cần kiểm tra lại thông tin liên hệ", outcome.reason());
    }

    @Test void administratorStillHasAuditAndAiSnapshots() {
        var event = RoomModerationHistory.builder().action("DECISION").toStatus(RoomStatus.APPROVED)
                .aiReviewStatus("CHECKED").reason("Đã xác minh thông tin").build();
        when(history.findTop50ByRoomIdOrderByCreatedAtDesc(room.getId())).thenReturn(List.of(event));
        assertEquals(1, service.view(room.getId(), admin.getEmail()).history().size());
    }
}
