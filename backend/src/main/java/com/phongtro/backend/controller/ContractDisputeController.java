package com.phongtro.backend.controller;

import com.phongtro.backend.common.ApiResponse;
import com.phongtro.backend.dto.dispute.DisputeDtos.*;
import com.phongtro.backend.service.ContractDisputeService;
import jakarta.validation.Valid;
import lombok.RequiredArgsConstructor;
import org.springframework.core.io.ByteArrayResource;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.multipart.MultipartFile;

import java.util.List;
import java.util.Map;
import java.util.UUID;

@RestController
@RequestMapping("/api/v1/contracts/{contractId}/disputes")
@RequiredArgsConstructor
@PreAuthorize("isAuthenticated()")
public class ContractDisputeController {

    private final ContractDisputeService disputeService;

    @PostMapping
    public ResponseEntity<ApiResponse<DisputeDetailResponse>> createDispute(
            @PathVariable UUID contractId,
            @Valid @RequestBody CreateDisputeRequest request,
            Authentication auth) {
        return ResponseEntity.ok(ApiResponse.success(
                disputeService.createDispute(contractId, request, auth.getName())
        ));
    }

    @GetMapping
    public ResponseEntity<ApiResponse<List<DisputeSummaryResponse>>> getDisputes(
            @PathVariable UUID contractId,
            Authentication auth) {
        return ResponseEntity.ok(ApiResponse.success(
                disputeService.getDisputesByContract(contractId, auth.getName())
        ));
    }

    @GetMapping("/{disputeId}")
    public ResponseEntity<ApiResponse<DisputeDetailResponse>> getDisputeDetail(
            @PathVariable UUID contractId,
            @PathVariable UUID disputeId,
            Authentication auth) {
        return ResponseEntity.ok(ApiResponse.success(
                disputeService.getDisputeDetail(contractId, disputeId, auth.getName())
        ));
    }

    @PostMapping("/{disputeId}/messages")
    public ResponseEntity<ApiResponse<DisputeDetailResponse>> postMessage(
            @PathVariable UUID contractId,
            @PathVariable UUID disputeId,
            @Valid @RequestBody RespondDisputeRequest request,
            Authentication auth) {
        return ResponseEntity.ok(ApiResponse.success(
                disputeService.postMessage(contractId, disputeId, request, auth.getName())
        ));
    }

    @PostMapping(value = "/{disputeId}/attachments", consumes = MediaType.MULTIPART_FORM_DATA_VALUE)
    public ResponseEntity<ApiResponse<DisputeAttachmentResponse>> uploadAttachment(
            @PathVariable UUID contractId,
            @PathVariable UUID disputeId,
            @RequestParam(value = "messageId", required = false) UUID messageId,
            @RequestParam("file") MultipartFile file,
            Authentication auth) {
        return ResponseEntity.ok(ApiResponse.success(
                disputeService.uploadAttachment(contractId, disputeId, messageId, file, auth.getName())
        ));
    }

    @GetMapping("/{disputeId}/attachments/{attachmentId}")
    public ResponseEntity<ByteArrayResource> downloadAttachment(
            @PathVariable UUID contractId,
            @PathVariable UUID disputeId,
            @PathVariable UUID attachmentId,
            Authentication auth) {
        byte[] data = disputeService.downloadAttachment(contractId, disputeId, attachmentId, auth.getName());
        String contentType = disputeService.getAttachmentContentType(contractId, disputeId, attachmentId);
        String fileName = disputeService.getAttachmentFileName(contractId, disputeId, attachmentId);

        return ResponseEntity.ok()
                .contentType(MediaType.parseMediaType(contentType != null ? contentType : "application/octet-stream"))
                .header(HttpHeaders.CONTENT_DISPOSITION, "inline; filename=\"" + fileName + "\"")
                .body(new ByteArrayResource(data));
    }

    @PostMapping("/{disputeId}/request-mediation")
    public ResponseEntity<ApiResponse<DisputeDetailResponse>> requestMediation(
            @PathVariable UUID contractId,
            @PathVariable UUID disputeId,
            @RequestBody(required = false) Map<String, String> body,
            Authentication auth) {
        String reason = body != null ? body.get("reason") : null;
        return ResponseEntity.ok(ApiResponse.success(
                disputeService.requestMediation(contractId, disputeId, reason, auth.getName())
        ));
    }

    @PostMapping("/{disputeId}/cancel")
    public ResponseEntity<ApiResponse<DisputeDetailResponse>> cancelDispute(
            @PathVariable UUID contractId,
            @PathVariable UUID disputeId,
            @RequestBody(required = false) Map<String, String> body,
            Authentication auth) {
        String reason = body != null ? body.get("reason") : null;
        return ResponseEntity.ok(ApiResponse.success(
                disputeService.cancelDispute(contractId, disputeId, reason, auth.getName())
        ));
    }
}
