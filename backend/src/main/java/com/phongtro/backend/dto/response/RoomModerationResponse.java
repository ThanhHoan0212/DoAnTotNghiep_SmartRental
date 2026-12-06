package com.phongtro.backend.dto.response;

import com.phongtro.backend.dto.ai.FraudCheckResponse;
import com.phongtro.backend.entity.RoomStatus;
import java.time.Instant;
import java.util.List;
import java.util.UUID;

public record RoomModerationResponse(
        UUID roomId, long version, RoomStatus status, String aiStatus,
        FraudCheckResponse assessment, Instant aiCheckedAt, List<HistoryItem> history, PublisherResult publisherResult) {
    public record PublisherResult(String title, String message, String reason, Instant updatedAt,
            String nextStep, boolean canEdit, boolean canResubmit) {}
    public record HistoryItem(UUID id, String actorName, String action,
            RoomStatus fromStatus, RoomStatus toStatus, String reason, long version,
            String aiStatus, FraudCheckResponse assessment, Instant createdAt) {}
}
