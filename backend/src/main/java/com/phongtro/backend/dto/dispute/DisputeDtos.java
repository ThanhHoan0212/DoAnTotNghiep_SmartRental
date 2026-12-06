package com.phongtro.backend.dto.dispute;

import com.phongtro.backend.entity.DisputeMessageType;
import com.phongtro.backend.entity.DisputeResolutionType;
import com.phongtro.backend.entity.DisputeStatus;
import com.phongtro.backend.entity.DisputeType;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;
import lombok.Builder;

import java.time.Instant;
import java.util.List;
import java.util.UUID;

public class DisputeDtos {

    public record CreateDisputeRequest(
            @NotNull(message = "Vui lòng chọn loại tranh chấp")
            DisputeType disputeType,

            @NotBlank(message = "Vui lòng nhập tiêu đề tranh chấp")
            @Size(max = 255, message = "Tiêu đề không vượt quá 255 ký tự")
            String title,

            @NotBlank(message = "Vui lòng mô tả chi tiết sự việc tranh chấp")
            String description,

            Double claimAmount,
            String expectedResolution,
            UUID closureRequestId,
            List<String> externalUrls
    ) {}

    public record RespondDisputeRequest(
            @NotBlank(message = "Vui lòng nhập nội dung phản hồi / thương lượng")
            String content,

            DisputeMessageType messageType,
            Double proposedAmount,
            List<String> externalUrls
    ) {}

    public record MediateDisputeRequest(
            @NotNull(message = "Vui lòng chọn trạng thái xử lý hòa giải")
            DisputeStatus status,

            DisputeResolutionType resolutionType,

            @NotBlank(message = "Vui lòng nhập ý kiến / biên bản hòa giải")
            String noteOrMinutes,

            String settlementAgreement,
            Double settlementAmount
    ) {}

    @Builder
    public record DisputeAttachmentResponse(
            UUID id,
            UUID messageId,
            UUID uploaderId,
            String uploaderName,
            String fileName,
            String fileType,
            Long fileSize,
            String downloadUrl,
            String externalUrl,
            Instant createdAt
    ) {}

    @Builder
    public record DisputeMessageResponse(
            UUID id,
            UUID senderId,
            String senderName,
            String senderEmail,
            String senderRole,
            DisputeMessageType messageType,
            String content,
            Double proposedAmount,
            Instant createdAt,
            List<DisputeAttachmentResponse> attachments
    ) {}

    @Builder
    public record DisputeSummaryResponse(
            UUID id,
            String disputeCode,
            UUID contractId,
            String contractCode,
            String roomTitle,
            UUID closureRequestId,
            UUID creatorId,
            String creatorName,
            String creatorRole,
            UUID respondentId,
            String respondentName,
            String respondentRole,
            DisputeType disputeType,
            String title,
            Double claimAmount,
            DisputeStatus status,
            DisputeResolutionType resolutionType,
            Double settlementAmount,
            Instant createdAt,
            Instant updatedAt,
            Instant resolvedAt
    ) {}

    @Builder
    public record DisputeDetailResponse(
            UUID id,
            String disputeCode,
            UUID contractId,
            String contractCode,
            String roomTitle,
            UUID closureRequestId,
            String closureRequestKind,
            String closureRequestStatus,
            String closureRequestReason,
            UUID creatorId,
            String creatorName,
            String creatorRole,
            UUID respondentId,
            String respondentName,
            String respondentRole,
            DisputeType disputeType,
            String title,
            String description,
            Double claimAmount,
            String expectedResolution,
            DisputeStatus status,
            String settlementRecord,
            String settlementAgreement,
            Double settlementAmount,
            DisputeResolutionType resolutionType,
            UUID mediatorId,
            String mediatorName,
            List<DisputeMessageResponse> messages,
            List<DisputeAttachmentResponse> attachments,
            Instant createdAt,
            Instant updatedAt,
            Instant resolvedAt
    ) {}
}
