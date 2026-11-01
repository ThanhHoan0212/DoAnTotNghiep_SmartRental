package com.phongtro.backend.controller;

import com.phongtro.backend.common.ApiResponse;
import com.phongtro.backend.common.PageResponse;
import com.phongtro.backend.dto.invoice.InvoiceDtos.*;
import com.phongtro.backend.entity.InvoiceStatus;
import com.phongtro.backend.service.RentalInvoiceService;
import jakarta.servlet.http.HttpServletRequest;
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
@RequestMapping("/api/v1")
@RequiredArgsConstructor
@PreAuthorize("isAuthenticated()")
public class RentalInvoiceController {

    private final RentalInvoiceService invoiceService;

    // 1. Tạo hóa đơn mới
    @PostMapping("/invoices")
    public ResponseEntity<ApiResponse<InvoiceDetailResponse>> createInvoice(
            @Valid @RequestBody CreateInvoiceRequest request,
            Authentication auth) {
        return ResponseEntity.ok(ApiResponse.success(
                invoiceService.createInvoice(request, auth.getName())
        ));
    }

    // 2. Cập nhật hóa đơn
    @PutMapping("/invoices/{id}")
    public ResponseEntity<ApiResponse<InvoiceDetailResponse>> updateInvoice(
            @PathVariable UUID id,
            @Valid @RequestBody UpdateInvoiceRequest request,
            Authentication auth) {
        return ResponseEntity.ok(ApiResponse.success(
                invoiceService.updateInvoice(id, request, auth.getName())
        ));
    }

    // 3. Phát hành hóa đơn (DRAFT -> ISSUED)
    @PostMapping("/invoices/{id}/issue")
    public ResponseEntity<ApiResponse<InvoiceDetailResponse>> issueInvoice(
            @PathVariable UUID id,
            Authentication auth) {
        return ResponseEntity.ok(ApiResponse.success(
                invoiceService.issueInvoice(id, auth.getName())
        ));
    }

    // 4. Hủy hóa đơn
    @PostMapping("/invoices/{id}/cancel")
    public ResponseEntity<ApiResponse<InvoiceDetailResponse>> cancelInvoice(
            @PathVariable UUID id,
            @RequestBody(required = false) Map<String, String> body,
            Authentication auth) {
        String reason = body != null ? body.get("reason") : null;
        return ResponseEntity.ok(ApiResponse.success(
                invoiceService.cancelInvoice(id, reason, auth.getName())
        ));
    }

    // 5. Chủ nhà xác nhận đã nhận tiền mặt / chuyển khoản
    @PostMapping("/invoices/{id}/confirm-manual-payment")
    public ResponseEntity<ApiResponse<InvoiceDetailResponse>> confirmManualPayment(
            @PathVariable UUID id,
            @Valid @RequestBody ConfirmPaymentRequest request,
            Authentication auth) {
        return ResponseEntity.ok(ApiResponse.success(
                invoiceService.confirmManualPayment(id, request, auth.getName())
        ));
    }

    // 6. Chi tiết hóa đơn
    @GetMapping("/invoices/{id}")
    public ResponseEntity<ApiResponse<InvoiceDetailResponse>> getInvoiceDetail(
            @PathVariable UUID id,
            Authentication auth) {
        return ResponseEntity.ok(ApiResponse.success(
                invoiceService.getInvoiceDetail(id, auth.getName())
        ));
    }

    // 7. Danh sách hóa đơn của tôi (Chủ nhà hoặc Người thuê)
    @GetMapping("/invoices/mine")
    public ResponseEntity<ApiResponse<PageResponse<InvoiceSummaryResponse>>> getMyInvoices(
            @RequestParam(defaultValue = "0") int page,
            @RequestParam(defaultValue = "10") int size,
            @RequestParam(required = false) UUID contractId,
            @RequestParam(required = false) InvoiceStatus status,
            @RequestParam(required = false) Integer month,
            @RequestParam(required = false) Integer year,
            Authentication auth) {
        return ResponseEntity.ok(ApiResponse.success(
                invoiceService.getMyInvoices(page, size, contractId, status, month, year, auth.getName())
        ));
    }

    // 8. Quản trị viên xem tất cả hóa đơn
    @GetMapping("/invoices/admin/all")
    @PreAuthorize("hasRole('ADMIN')")
    public ResponseEntity<ApiResponse<PageResponse<InvoiceSummaryResponse>>> getAllInvoicesAdmin(
            @RequestParam(defaultValue = "0") int page,
            @RequestParam(defaultValue = "10") int size,
            @RequestParam(required = false) UUID contractId,
            @RequestParam(required = false) InvoiceStatus status,
            @RequestParam(required = false) Integer month,
            @RequestParam(required = false) Integer year,
            Authentication auth) {
        return ResponseEntity.ok(ApiResponse.success(
                invoiceService.getAllInvoicesAdmin(page, size, contractId, status, month, year, auth.getName())
        ));
    }

    // 9. Danh sách hóa đơn của 1 hợp đồng
    @GetMapping("/contracts/{contractId}/invoices")
    public ResponseEntity<ApiResponse<List<InvoiceSummaryResponse>>> getInvoicesByContract(
            @PathVariable UUID contractId,
            Authentication auth) {
        return ResponseEntity.ok(ApiResponse.success(
                invoiceService.getInvoicesByContract(contractId, auth.getName())
        ));
    }

    // 10. Gợi ý chỉ số điện nước cũ từ hóa đơn trước
    @GetMapping("/contracts/{contractId}/invoices/previous-indexes")
    public ResponseEntity<ApiResponse<PreviousMeterIndexesResponse>> getPreviousMeterIndexes(
            @PathVariable UUID contractId,
            Authentication auth) {
        return ResponseEntity.ok(ApiResponse.success(
                invoiceService.getPreviousMeterIndexes(contractId, auth.getName())
        ));
    }

    // 11. Tạo liên kết thanh toán VNPAY cho hóa đơn
    @PostMapping("/invoices/{id}/vnpay")
    public ResponseEntity<ApiResponse<VnpayInvoicePaymentResponse>> createVnpayPayment(
            @PathVariable UUID id,
            Authentication auth,
            HttpServletRequest request) {
        return ResponseEntity.ok(ApiResponse.success(
                invoiceService.createVnpayPayment(id, auth.getName(), request.getRemoteAddr())
        ));
    }

    // 12. Xác nhận thanh toán Sandbox cho hóa đơn theo ID
    @PostMapping("/invoices/{id}/vnpay/sandbox-confirm")
    public ResponseEntity<ApiResponse<InvoiceDetailResponse>> confirmVnpayPaymentSandbox(
            @PathVariable UUID id,
            @RequestBody(required = false) Map<String, String> body,
            Authentication auth) {
        String reference = body != null ? body.get("paymentReference") : null;
        return ResponseEntity.ok(ApiResponse.success(
                invoiceService.confirmVnpayPaymentSandbox(id, reference, auth.getName())
        ));
    }

    // 12b. Xác nhận thanh toán Sandbox theo mã tham chiếu
    @PostMapping("/invoices/vnpay/sandbox-confirm-ref/{reference}")
    public ResponseEntity<ApiResponse<InvoiceDetailResponse>> confirmVnpayPaymentSandboxByReference(
            @PathVariable String reference,
            Authentication auth) {
        return ResponseEntity.ok(ApiResponse.success(
                invoiceService.confirmVnpayPaymentSandbox(reference, auth.getName())
        ));
    }

    // 12c. Xử lý kết quả trả về từ VNPAY cho hóa đơn
    @PostMapping("/invoices/vnpay/return")
    public ResponseEntity<ApiResponse<InvoiceDetailResponse>> processVnpayReturn(
            @RequestBody Map<String, String> fields,
            Authentication auth) {
        return ResponseEntity.ok(ApiResponse.success(
                invoiceService.processVnpayReturn(fields, auth.getName())
        ));
    }

    // 12d. Tra cứu trạng thái hóa đơn theo mã tham chiếu VNPAY
    @GetMapping("/invoices/vnpay/status/{reference}")
    public ResponseEntity<ApiResponse<InvoiceDetailResponse>> getInvoiceStatusByReference(
            @PathVariable String reference,
            Authentication auth) {
        return ResponseEntity.ok(ApiResponse.success(
                invoiceService.getInvoiceByPaymentReference(reference, auth.getName())
        ));
    }

    // 13. Tải lên tệp/ảnh công tơ
    @PostMapping(value = "/invoices/{id}/attachments", consumes = MediaType.MULTIPART_FORM_DATA_VALUE)
    public ResponseEntity<ApiResponse<InvoiceAttachmentResponse>> uploadAttachment(
            @PathVariable UUID id,
            @RequestParam(value = "attachmentType", defaultValue = "METER_IMAGE") String attachmentType,
            @RequestParam("file") MultipartFile file,
            Authentication auth) {
        return ResponseEntity.ok(ApiResponse.success(
                invoiceService.uploadAttachment(id, attachmentType, file, auth.getName())
        ));
    }

    // 14. Tải xuống tệp đính kèm
    @GetMapping("/invoices/{id}/attachments/{attachmentId}")
    public ResponseEntity<ByteArrayResource> downloadAttachment(
            @PathVariable UUID id,
            @PathVariable UUID attachmentId,
            Authentication auth) {
        byte[] data = invoiceService.downloadAttachment(id, attachmentId, auth.getName());
        String contentType = invoiceService.getAttachmentContentType(id, attachmentId);
        String fileName = invoiceService.getAttachmentFileName(id, attachmentId);

        return ResponseEntity.ok()
                .contentType(MediaType.parseMediaType(contentType != null ? contentType : "application/octet-stream"))
                .header(HttpHeaders.CONTENT_DISPOSITION, "inline; filename=\"" + fileName + "\"")
                .body(new ByteArrayResource(data));
    }
}
