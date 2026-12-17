package com.phongtro.backend.controller;

import com.phongtro.backend.common.ApiResponse;
import com.phongtro.backend.dto.smartca.*;
import com.phongtro.backend.service.SmartCaService;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.validation.Valid;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.*;

import java.util.List;
import java.util.UUID;

@Slf4j
@RestController
@RequiredArgsConstructor
@Tag(name = "VNPT SmartCA Remote Signing", description = "Tích hợp ký số từ xa hợp đồng thuê phòng qua VNPT SmartCA")
public class SmartCaController {

    private final SmartCaService smartCaService;
    @GetMapping("/api/v1/smartca/capabilities")
    @PreAuthorize("isAuthenticated()")
    public ApiResponse<java.util.Map<String,Object>> capabilities() { return ApiResponse.success(smartCaService.capabilities()); }

    @GetMapping("/api/v1/contracts/{id}/smartca/current")
    @PreAuthorize("isAuthenticated()")
    public ApiResponse<SmartCaInitiateResponse> current(@PathVariable UUID id, Authentication auth) {
        return ApiResponse.success(smartCaService.currentSigning(id,auth.getName()));
    }
    @PostMapping("/api/v1/contracts/{id}/smartca/cancel/{transactionId}")
    @PreAuthorize("isAuthenticated()")
    public ApiResponse<SmartCaStatusResponse> cancel(@PathVariable UUID id,@PathVariable String transactionId,Authentication auth) {
        return ApiResponse.success(smartCaService.cancelSigning(id,auth.getName(),transactionId));
    }
    @GetMapping("/api/v1/contracts/{id}/smartca/document/info")
    @PreAuthorize("isAuthenticated()")
    public ApiResponse<java.util.Map<String,Object>> documentInfo(@PathVariable UUID id,Authentication auth) {
        return ApiResponse.success(smartCaService.documentInfo(id,auth.getName()));
    }
    @GetMapping("/api/v1/contracts/{id}/smartca/document")
    @PreAuthorize("isAuthenticated()")
    public ResponseEntity<byte[]> document(@PathVariable UUID id, Authentication auth,
                                            @RequestParam(defaultValue = "false") boolean readingCopy) {
        byte[] pdf = readingCopy ? smartCaService.readingCopy(id, auth.getName()) : smartCaService.document(id, auth.getName());
        String filename = "contract-" + id + (readingCopy ? "-reading-copy.pdf" : ".pdf");
        return ResponseEntity.ok().contentType(org.springframework.http.MediaType.APPLICATION_PDF)
                .cacheControl(org.springframework.http.CacheControl.noStore())
                .header("Content-Disposition","attachment; filename=" + filename)
                .header("X-Content-Type-Options","nosniff").body(pdf);
    }

    @Operation(summary = "Khởi tạo giao dịch ký số hợp đồng qua VNPT SmartCA")
    @PostMapping("/api/v1/contracts/{id}/smartca/initiate")
    @PreAuthorize("isAuthenticated()")
    public ResponseEntity<ApiResponse<SmartCaInitiateResponse>> initiateSigning(
            @PathVariable UUID id,
            @RequestBody(required = false) SmartCaInitiateRequest request,
            Authentication authentication) {

        log.info("API initiate SmartCA sign for contract [{}]", id);
        SmartCaInitiateResponse response = smartCaService.initiateSigning(
                id,
                authentication.getName(),
                request != null ? request : new SmartCaInitiateRequest()
        );
        return ResponseEntity.ok(ApiResponse.success(response));
    }

    @Operation(summary = "Xác nhận mô phỏng khi máy chủ bật chế độ mô phỏng; ký thật xác nhận qua ứng dụng SmartCA")
    @PostMapping("/api/v1/contracts/{id}/smartca/confirm")
    @PreAuthorize("isAuthenticated()")
    public ResponseEntity<ApiResponse<SmartCaStatusResponse>> confirmSigning(
            @PathVariable UUID id,
            @Valid @RequestBody SmartCaConfirmRequest request,
            Authentication authentication) {

        log.info("API confirm SmartCA sign for contract [{}] txn [{}]", id, request.getTransactionId());
        SmartCaStatusResponse response = smartCaService.confirmSigning(
                id,
                authentication.getName(),
                request
        );
        return ResponseEntity.ok(ApiResponse.success(response));
    }

    @Operation(summary = "Tra cứu tiến trình ký số VNPT SmartCA của hợp đồng")
    @GetMapping("/api/v1/contracts/{id}/smartca/status/{transactionId}")
    @PreAuthorize("isAuthenticated()")
    public ResponseEntity<ApiResponse<SmartCaStatusResponse>> getSigningStatus(
            @PathVariable UUID id,
            @PathVariable String transactionId,
            Authentication authentication) {

        log.info("API check SmartCA sign status for contract [{}] txn [{}]", id, transactionId);
        SmartCaStatusResponse response = smartCaService.getSigningStatus(
                id,
                authentication.getName(),
                transactionId
        );
        return ResponseEntity.ok(ApiResponse.success(response));
    }

    @Operation(summary = "Lấy danh sách chứng thư số cá nhân trên hệ thống VNPT SmartCA")
    @GetMapping("/api/v1/smartca/certificates")
    @PreAuthorize("isAuthenticated()")
    public ResponseEntity<ApiResponse<List<SmartCaCertificateInfo>>> getCertificates(Authentication authentication) {
        log.debug("API get SmartCA certificates for authenticated user");
        List<SmartCaCertificateInfo> certs = smartCaService.getCertificates(authentication.getName());
        return ResponseEntity.ok(ApiResponse.success(certs));
    }
}
