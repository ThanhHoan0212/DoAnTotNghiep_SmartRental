package com.phongtro.backend.service;

import com.phongtro.backend.common.PageResponse;
import com.phongtro.backend.dto.invoice.InvoiceDtos.*;
import com.phongtro.backend.entity.InvoiceStatus;
import org.springframework.web.multipart.MultipartFile;

import java.util.List;
import java.util.UUID;

public interface RentalInvoiceService {

    InvoiceDetailResponse createInvoice(CreateInvoiceRequest request, String email);

    InvoiceDetailResponse updateInvoice(UUID id, UpdateInvoiceRequest request, String email);

    InvoiceDetailResponse issueInvoice(UUID id, String email);

    InvoiceDetailResponse cancelInvoice(UUID id, String reason, String email);

    InvoiceDetailResponse confirmManualPayment(UUID id, ConfirmPaymentRequest request, String email);

    InvoiceDetailResponse getInvoiceDetail(UUID id, String email);

    List<InvoiceSummaryResponse> getInvoicesByContract(UUID contractId, String email);

    PageResponse<InvoiceSummaryResponse> getMyInvoices(int page, int size, UUID contractId, InvoiceStatus status, Integer month, Integer year, String email);

    PageResponse<InvoiceSummaryResponse> getAllInvoicesAdmin(int page, int size, UUID contractId, InvoiceStatus status, Integer month, Integer year, String email);

    PreviousMeterIndexesResponse getPreviousMeterIndexes(UUID contractId, String email);

    VnpayInvoicePaymentResponse createVnpayPayment(UUID id, String email, String ip);

    InvoiceDetailResponse confirmVnpayPaymentSandbox(String reference, String email);

    InvoiceDetailResponse confirmVnpayPaymentSandbox(UUID invoiceId, String reference, String email);

    InvoiceDetailResponse processVnpayReturn(java.util.Map<String, String> fields, String email);

    InvoiceDetailResponse getInvoiceByPaymentReference(String reference, String email);

    InvoiceAttachmentResponse uploadAttachment(UUID id, String attachmentType, MultipartFile file, String email);

    byte[] downloadAttachment(UUID id, UUID attachmentId, String email);

    String getAttachmentContentType(UUID id, UUID attachmentId);

    String getAttachmentFileName(UUID id, UUID attachmentId);
}
