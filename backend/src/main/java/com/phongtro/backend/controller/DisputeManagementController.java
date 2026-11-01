package com.phongtro.backend.controller;

import com.phongtro.backend.common.ApiResponse;
import com.phongtro.backend.common.PageResponse;
import com.phongtro.backend.dto.dispute.DisputeDtos.*;
import com.phongtro.backend.entity.DisputeStatus;
import com.phongtro.backend.entity.DisputeType;
import com.phongtro.backend.service.ContractDisputeService;
import jakarta.validation.Valid;
import lombok.RequiredArgsConstructor;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.*;

import java.util.UUID;

@RestController
@RequestMapping("/api/v1/disputes")
@RequiredArgsConstructor
@PreAuthorize("isAuthenticated()")
public class DisputeManagementController {

    private final ContractDisputeService disputeService;

    @GetMapping("/mine")
    public ResponseEntity<ApiResponse<PageResponse<DisputeSummaryResponse>>> getMyDisputes(
            @RequestParam(defaultValue = "0") int page,
            @RequestParam(defaultValue = "10") int size,
            @RequestParam(required = false) DisputeStatus status,
            Authentication auth) {
        return ResponseEntity.ok(ApiResponse.success(
                disputeService.getMyDisputes(page, size, status, auth.getName())
        ));
    }

    @GetMapping("/admin")
    @PreAuthorize("hasRole('ADMIN')")
    public ResponseEntity<ApiResponse<PageResponse<DisputeSummaryResponse>>> getAllDisputesAdmin(
            @RequestParam(defaultValue = "0") int page,
            @RequestParam(defaultValue = "10") int size,
            @RequestParam(required = false) DisputeStatus status,
            @RequestParam(required = false) DisputeType type,
            Authentication auth) {
        return ResponseEntity.ok(ApiResponse.success(
                disputeService.getAllDisputesAdmin(page, size, status, type, auth.getName())
        ));
    }

    @PostMapping("/admin/{contractId}/{disputeId}/mediate")
    @PreAuthorize("hasRole('ADMIN')")
    public ResponseEntity<ApiResponse<DisputeDetailResponse>> adminMediate(
            @PathVariable UUID contractId,
            @PathVariable UUID disputeId,
            @Valid @RequestBody MediateDisputeRequest request,
            Authentication auth) {
        return ResponseEntity.ok(ApiResponse.success(
                disputeService.adminMediate(contractId, disputeId, request, auth.getName())
        ));
    }
}
