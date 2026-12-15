package com.phongtro.backend.service;

import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.phongtro.backend.client.AiServiceClient;
import com.phongtro.backend.dto.ai.*;
import com.phongtro.backend.dto.notification.NotificationDtos.SendNotificationCommand;
import com.phongtro.backend.dto.request.UpdateRoomStatusRequest;
import com.phongtro.backend.dto.response.RoomModerationResponse;
import com.phongtro.backend.entity.*;
import com.phongtro.backend.exception.*;
import com.phongtro.backend.repository.*;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.dao.OptimisticLockingFailureException;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.transaction.support.TransactionSynchronization;
import org.springframework.transaction.support.TransactionSynchronizationManager;
import java.time.Instant;
import java.util.*;

@Service @RequiredArgsConstructor @Slf4j
public class RoomModerationService {
    private final RoomRepository rooms;
    private final UserRepository users;
    private final RoomModerationHistoryRepository history;
    private final ContractRepository contracts;
    private final AiServiceClient ai;
    private final ObjectMapper json;
    private final NotificationService notifications;

    @Transactional(readOnly = true)
    public Optional<FraudCheckResponse> checkFraud(FraudCheckRequest request) {
        // Read committed public content for each assessment, even after AI restarts or a listing is hidden.
        var references = rooms.findFraudReferences(Set.of(RoomStatus.APPROVED, RoomStatus.RESERVED, RoomStatus.RENTED));
        request.setReferenceListings(references.stream()
                .filter(ref -> !ref.roomId().equals(request.getRoomId())).toList());
        return ai.checkListingFraud(request);
    }

    public void assess(Room room) {
        room.setAiCheckedAt(Instant.now());
        room.setAiReviewStatus("UNAVAILABLE");
        room.setAiReviewJson(null);
        FraudCheckRequest request = FraudCheckRequest.builder().roomId(room.getId()).title(room.getTitle())
                .description(Objects.toString(room.getDescription(), ""))
                .price(room.getPrice()).area(room.getArea()).district(room.getDistrict()).address(room.getAddress())
                .imageUrls(room.getImages().stream().map(RoomImage::getImageUrl).toList()).build();
        try {
            checkFraud(request).filter(this::validAssessment).ifPresent(result -> {
                room.setAiReviewJson(encode(result));
                room.setAiReviewStatus("CHECKED");
            });
        } catch (RuntimeException ex) {
            // Missing/invalid AI output must never become a low-risk or approval result.
            log.warn("AI moderation unavailable for room {}: {}", room.getId(), ex.getClass().getSimpleName());
        }
    }

    public boolean validAssessment(FraudCheckResponse result) {
        return result != null && result.getFraudScore() != null && Double.isFinite(result.getFraudScore())
                && result.getFraudScore() >= 0 && result.getFraudScore() <= 1
                && Set.of("LOW", "MEDIUM", "HIGH").contains(Objects.toString(result.getRiskLevel(), ""));
    }

    public void record(Room room, User actor, String action, RoomStatus previous, String reason) {
        history.save(RoomModerationHistory.builder().roomId(room.getId()).actorId(actor.getId())
                .actorName(actor.getFullName()).action(action).fromStatus(previous).toStatus(room.getStatus())
                .reason(reason).moderationVersion(room.getModerationVersion()).aiReviewStatus(room.getAiReviewStatus())
                .aiReviewJson(room.getAiReviewJson()).createdAt(Instant.now()).build());
    }

    @Transactional(readOnly = true)
    public RoomModerationResponse view(UUID id, String email) {
        Room room = rooms.findById(id).orElseThrow(() -> new AppException(ErrorCode.RESOURCE_NOT_FOUND));
        User actor = user(email);
        if (actor.getRole() != Role.ADMIN && !actor.getId().equals(room.getLandlord().getId())) {
            throw new AppException(ErrorCode.UNAUTHORIZED);
        }
        return response(room, actor.getRole() == Role.ADMIN);
    }

    @Transactional
    public RoomModerationResponse recheck(UUID id, long version, String email) {
        User actor = admin(email);
        Room room = locked(id);
        checkVersion(room, version);
        checkContract(room);
        assess(room);
        room.setModerationVersion(room.getModerationVersion() + 1);
        rooms.save(room);
        record(room, actor, "AI_RECHECK", room.getStatus(), "Quản trị viên yêu cầu đánh giá lại AI");
        return response(room, true);
    }

    @Transactional
    public Room decide(UUID id, UpdateRoomStatusRequest request, String email) {
        User actor = admin(email);
        Room room = locked(id);
        checkVersion(room, request.getVersion());
        checkContract(room);
        RoomStatus next = request.getStatus(), previous = room.getStatus();
        if (next == null || !Set.of(RoomStatus.APPROVED, RoomStatus.REJECTED, RoomStatus.HIDDEN).contains(next)
                || next == previous || (next == RoomStatus.REJECTED && previous != RoomStatus.PENDING)
                || (next == RoomStatus.HIDDEN && previous != RoomStatus.APPROVED && previous != RoomStatus.PENDING)) {
            throw new AppException(ErrorCode.OPERATION_NOT_ALLOWED, "Chuyển trạng thái kiểm duyệt không hợp lệ. Vui lòng tải lại tin.");
        }
        String reason = request.getReason() == null ? "" : request.getReason().trim();
        if (reason.length() < 5 || reason.length() > 2000) {
            throw new AppException(ErrorCode.VALIDATION_FAILED, "Lý do kiểm duyệt phải dài từ 5 đến 2000 ký tự");
        }
        if (next == RoomStatus.APPROVED) {
            rooms.lockPublication();
            boolean hadAssessment = "CHECKED".equals(room.getAiReviewStatus());
            String reviewed = duplicateMatch(decode(room.getAiReviewJson()));
            assess(room);
            if (hadAssessment && !"CHECKED".equals(room.getAiReviewStatus())) {
                throw new AppException(ErrorCode.OPERATION_NOT_ALLOWED,
                        "Chưa thể kiểm tra tin trùng mới. Hãy chọn “Đánh giá lại bằng AI” để cập nhật trước khi duyệt.");
            }
            String current = duplicateMatch(decode(room.getAiReviewJson()));
            if (current != null && !current.equals(reviewed)) {
                throw new AppException(ErrorCode.OPERATION_NOT_ALLOWED,
                        "Phát hiện tin tương tự mới. Hãy chọn “Đánh giá lại bằng AI” và kiểm tra tin " + current + " trước khi duyệt.");
            }
        }
        room.setStatus(next);
        room.setModerationVersion(room.getModerationVersion() + 1);
        rooms.save(room);
        record(room, actor, "DECISION", previous, reason);
        String title = switch (next) {
            case APPROVED -> "Tin đăng của bạn đã được duyệt";
            case REJECTED -> "Tin đăng cần chỉnh sửa trước khi duyệt";
            default -> "Tin đăng của bạn đã bị ẩn";
        };
        String guidance = next == RoomStatus.APPROVED ? "Tin đã được công khai để người thuê tìm thấy."
                : "Vui lòng xem lý do, sửa thông tin và gửi kiểm duyệt lại trong Tin đăng của tôi.";
        notifications.sendNotification(SendNotificationCommand.builder().recipientId(room.getLandlord().getId())
                .senderId(actor.getId()).title(title)
                .content("Tin \"" + room.getTitle() + "\". " + reason + " " + guidance)
                .type(NotificationType.SYSTEM).targetType("ROOM").targetId(id.toString())
                .actionUrl("/my-rooms?room=" + id).priority(NotificationPriority.NORMAL).build());
        if (next == RoomStatus.APPROVED) {
            Map<String, Object> feature = Map.of("room_id", id.toString(), "title", room.getTitle(),
                    "district", room.getDistrict(), "price", room.getPrice(), "area", room.getArea(),
                    "amenities", room.getAmenities().stream().map(Amenity::getName).toList());
            // Publish only after the DB decision commits; a rollback must not expose a room to AI.
            Runnable sync = () -> ai.syncRoomFeature(feature);
            if (TransactionSynchronizationManager.isSynchronizationActive()) {
                TransactionSynchronizationManager.registerSynchronization(new TransactionSynchronization() {
                    @Override public void afterCommit() { sync.run(); }
                });
            } else sync.run();
        }
        return room;
    }

    public void checkContract(Room room) {
        if (Set.of(RoomStatus.RESERVED, RoomStatus.RENTED).contains(room.getStatus())
                || contracts.existsByRoomAndStatus(room, ContractStatus.ACTIVE)
                || contracts.existsByRoomAndStatusIn(room, List.of(ContractStatus.AWAITING_DEPOSIT, ContractStatus.AWAITING_SIGNATURES))) {
            throw new AppException(ErrorCode.OPERATION_NOT_ALLOWED, "Phòng đang giữ chỗ hoặc cho thuê phải được xử lý qua hợp đồng.");
        }
    }

    private void checkVersion(Room room, Long version) {
        if (version == null || version != room.getModerationVersion())
            throw new OptimisticLockingFailureException("Tin đã thay đổi, vui lòng tải lại trước khi kiểm duyệt");
    }
    private Room locked(UUID id) {
        return rooms.findByIdForUpdate(id).orElseThrow(() -> new AppException(ErrorCode.RESOURCE_NOT_FOUND));
    }
    private User user(String email) {
        return users.findByEmail(Objects.toString(email, "")).orElseThrow(() -> new AppException(ErrorCode.UNAUTHORIZED));
    }
    private User admin(String email) {
        User actor = user(email);
        if (actor.getRole() != Role.ADMIN) throw new AppException(ErrorCode.UNAUTHORIZED);
        return actor;
    }
    private static String duplicateMatch(FraudCheckResponse result) {
        if (result != null && result.getDetails() != null
                && result.getDetails().get("duplicate_analysis") instanceof Map<?, ?> match
                && match.get("duplicate_score") instanceof Number score && score.doubleValue() > 0) {
            return Objects.toString(match.get("matched_listing_id"), null);
        }
        return null;
    }
    private String encode(FraudCheckResponse value) {
        try { return json.writeValueAsString(value); }
        catch (JsonProcessingException ex) { throw new IllegalStateException("Cannot save AI assessment", ex); }
    }
    private FraudCheckResponse decode(String value) {
        if (value == null) return null;
        try { return json.readValue(value, FraudCheckResponse.class); }
        catch (JsonProcessingException ex) { throw new IllegalStateException("Invalid stored AI assessment", ex); }
    }
    private RoomModerationResponse response(Room room, boolean includeInternalDetails) {
        return new RoomModerationResponse(room.getId(), room.getModerationVersion(), room.getStatus(), room.getAiReviewStatus(),
                includeInternalDetails ? decode(room.getAiReviewJson()) : null, room.getAiCheckedAt(),
                includeInternalDetails ? history.findTop50ByRoomIdOrderByCreatedAtDesc(room.getId()).stream()
                .map(h -> new RoomModerationResponse.HistoryItem(h.getId(), h.getActorName(), h.getAction(), h.getFromStatus(),
                        h.getToStatus(), h.getReason(), h.getModerationVersion(), h.getAiReviewStatus(), decode(h.getAiReviewJson()), h.getCreatedAt())).toList() : List.of(),
                publisherResult(room));
    }

    private RoomModerationResponse.PublisherResult publisherResult(Room room) {
        // AI rechecks are administrative work, not a new outcome for the publisher.
        RoomModerationHistory latest = history.findFirstByRoomIdAndActionNotOrderByCreatedAtDesc(room.getId(), "AI_RECHECK").orElse(null);
        boolean matches = latest != null && latest.getToStatus() == room.getStatus();
        boolean decision = matches && "DECISION".equals(latest.getAction());
        String reason = decision ? latest.getReason() : null;
        Instant updated = matches ? latest.getCreatedAt() : null;
        return switch (room.getStatus()) {
            case PENDING -> new RoomModerationResponse.PublisherResult("Tin đang chờ kiểm duyệt",
                    "Tin đã được gửi đến quản trị viên. Kết quả sẽ được cập nhật tại đây khi việc kiểm tra hoàn tất.", null, updated,
                    "Bạn có thể bổ sung thông tin nếu cần. Sau khi sửa, tin sẽ được gửi kiểm duyệt lại.", true, false);
            case APPROVED -> new RoomModerationResponse.PublisherResult("Tin đã được duyệt",
                    "Tin của bạn đang được hiển thị để người thuê tìm thấy và liên hệ.", reason, updated,
                    "Bạn có thể xem tin đã đăng. Nếu sửa nội dung, tin sẽ cần được duyệt lại.", true, false);
            case REJECTED -> new RoomModerationResponse.PublisherResult("Tin cần chỉnh sửa trước khi duyệt",
                    "Tin chưa được công khai. Vui lòng xem nội dung cần chỉnh sửa bên dưới.", reason, updated,
                    "Chọn Sửa tin và gửi duyệt lại, bổ sung thông tin theo yêu cầu của quản trị viên.", true, false);
            case HIDDEN -> new RoomModerationResponse.PublisherResult(decision ? "Tin đã bị ẩn" : "Tin đang được ẩn",
                    decision ? "Quản trị viên đã tạm ẩn tin của bạn. Tin hiện không hiển thị trong danh sách tìm phòng."
                            : "Tin hiện không hiển thị trong danh sách tìm phòng.", reason, updated,
                    decision ? "Chỉnh sửa theo lý do bên dưới, sau đó gửi kiểm duyệt lại."
                            : "Khi muốn đăng lại, bạn có thể gửi tin để quản trị viên kiểm duyệt.", true, !decision);
            case RESERVED -> new RoomModerationResponse.PublisherResult("Phòng đang được giữ chỗ",
                    "Phòng đang có yêu cầu thuê được xử lý theo hợp đồng.", null, null,
                    "Theo dõi yêu cầu thuê tại mục Hợp đồng.", false, false);
            case RENTED -> new RoomModerationResponse.PublisherResult("Phòng đã được cho thuê",
                    "Phòng đang được quản lý theo hợp đồng thuê.", null, null,
                    "Theo dõi tình trạng phòng và người thuê tại mục Hợp đồng.", false, false);
        };
    }
}
