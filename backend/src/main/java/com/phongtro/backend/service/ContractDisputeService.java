package com.phongtro.backend.service;

import com.phongtro.backend.common.PageResponse;
import com.phongtro.backend.dto.dispute.DisputeDtos.*;
import com.phongtro.backend.entity.DisputeStatus;
import com.phongtro.backend.entity.DisputeType;
import org.springframework.web.multipart.MultipartFile;

import java.util.List;
import java.util.UUID;

public interface ContractDisputeService {

    DisputeDetailResponse createDispute(UUID contractId, CreateDisputeRequest request, String email);

    DisputeDetailResponse getDisputeDetail(UUID contractId, UUID disputeId, String email);

    List<DisputeSummaryResponse> getDisputesByContract(UUID contractId, String email);

    PageResponse<DisputeSummaryResponse> getMyDisputes(int page, int size, DisputeStatus status, String email);

    PageResponse<DisputeSummaryResponse> getAllDisputesAdmin(int page, int size, DisputeStatus status, DisputeType type, String email);

    DisputeDetailResponse postMessage(UUID contractId, UUID disputeId, RespondDisputeRequest request, String email);

    DisputeAttachmentResponse uploadAttachment(UUID contractId, UUID disputeId, UUID messageId, MultipartFile file, String email);

    byte[] downloadAttachment(UUID contractId, UUID disputeId, UUID attachmentId, String email);

    String getAttachmentContentType(UUID contractId, UUID disputeId, UUID attachmentId);

    String getAttachmentFileName(UUID contractId, UUID disputeId, UUID attachmentId);

    DisputeDetailResponse requestMediation(UUID contractId, UUID disputeId, String reason, String email);

    DisputeDetailResponse adminMediate(UUID contractId, UUID disputeId, MediateDisputeRequest request, String email);

    DisputeDetailResponse cancelDispute(UUID contractId, UUID disputeId, String reason, String email);
}
