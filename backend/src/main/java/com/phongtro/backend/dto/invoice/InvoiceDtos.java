package com.phongtro.backend.dto.invoice;

import com.phongtro.backend.entity.InvoicePaymentMethod;
import com.phongtro.backend.entity.InvoiceStatus;
import com.phongtro.backend.entity.WaterCalculationType;
import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotNull;
import lombok.Builder;

import java.time.Instant;
import java.time.LocalDate;
import java.util.List;
import java.util.UUID;

public class InvoiceDtos {

    public record CreateInvoiceRequest(
            @NotNull(message = "Vui lòng chọn hợp đồng thuê phòng")
            UUID contractId,

            @NotNull(message = "Vui lòng nhập tháng tính tiền")
            @Min(value = 1, message = "Tháng từ 1 đến 12")
            @Max(value = 12, message = "Tháng từ 1 đến 12")
            Integer billingMonth,

            @NotNull(message = "Vui lòng nhập năm tính tiền")
            @Min(value = 2020, message = "Năm không hợp lệ")
            Integer billingYear,

            LocalDate periodStartDate,
            LocalDate periodEndDate,

            @NotNull(message = "Vui lòng chọn hạn chót nộp tiền")
            LocalDate dueDate,

            Double roomRentAmount,

            // Điện
            Double electricityOldIndex,
            Double electricityNewIndex,
            Double electricityUnitPrice,
            String electricityMeterImageUrl,

            // Nước
            WaterCalculationType waterCalculationType,
            Double waterOldIndex,
            Double waterNewIndex,
            Double waterUsage,
            Double waterUnitPrice,
            String waterMeterImageUrl,

            // Dịch vụ
            Double internetAmount,
            Double garbageAmount,
            Integer parkingCount,
            Double parkingAmount,
            Double serviceAmount,
            Double otherAmount,
            String otherDescription,

            // Giảm trừ
            Double discountAmount,
            String discountReason,

            String notes,
            Boolean isIssued
    ) {}

    public record UpdateInvoiceRequest(
            LocalDate periodStartDate,
            LocalDate periodEndDate,

            @NotNull(message = "Vui lòng chọn hạn chót nộp tiền")
            LocalDate dueDate,

            Double roomRentAmount,

            // Điện
            Double electricityOldIndex,
            Double electricityNewIndex,
            Double electricityUnitPrice,
            String electricityMeterImageUrl,

            // Nước
            WaterCalculationType waterCalculationType,
            Double waterOldIndex,
            Double waterNewIndex,
            Double waterUsage,
            Double waterUnitPrice,
            String waterMeterImageUrl,

            // Dịch vụ
            Double internetAmount,
            Double garbageAmount,
            Integer parkingCount,
            Double parkingAmount,
            Double serviceAmount,
            Double otherAmount,
            String otherDescription,

            // Giảm trừ
            Double discountAmount,
            String discountReason,

            String notes,
            Boolean isIssued
    ) {}

    public record ConfirmPaymentRequest(
            @NotNull(message = "Vui lòng chọn phương thức thanh toán")
            InvoicePaymentMethod paymentMethod,

            @NotNull(message = "Vui lòng nhập số tiền thực thu")
            @jakarta.validation.constraints.PositiveOrZero(message = "Số tiền thực thu không được âm")
            Double paidAmount,
            String paymentNotes
    ) {}

    public record InvoiceTotals(long count, double billed, double received) {}

    @lombok.Getter
    public static class InvoicePage extends com.phongtro.backend.common.PageResponse<InvoiceSummaryResponse> {
        private final java.util.Map<InvoiceStatus, InvoiceTotals> totals;

        public InvoicePage(org.springframework.data.domain.Page<InvoiceSummaryResponse> page,
                           java.util.Map<InvoiceStatus, InvoiceTotals> totals) {
            super(page.getContent(), page.getNumber(), page.getSize(), page.getTotalElements(),
                    page.getTotalPages(), page.isLast());
            this.totals = totals;
        }
    }

    @Builder
    public record InvoiceSummaryResponse(
            UUID id,
            String invoiceCode,
            UUID contractId,
            String contractCode,
            UUID roomId,
            String roomTitle,
            String roomAddress,
            Integer billingMonth,
            Integer billingYear,
            LocalDate dueDate,
            Double totalAmount,
            Double paidAmount,
            InvoiceStatus status,
            String statusDisplayName,
            InvoicePaymentMethod paymentMethod,
            String paymentMethodDisplayName,
            Instant paidAt,
            String landlordName,
            String tenantName,
            Instant createdAt
    ) {}

    @Builder
    public record InvoiceDetailResponse(
            UUID id,
            String invoiceCode,
            UUID contractId,
            String contractCode,
            UUID roomId,
            String roomTitle,
            String roomAddress,
            UUID landlordId,
            String landlordName,
            String landlordEmail,
            String landlordPhone,
            UUID tenantId,
            String tenantName,
            String tenantEmail,
            String tenantPhone,
            Integer billingMonth,
            Integer billingYear,
            LocalDate periodStartDate,
            LocalDate periodEndDate,
            LocalDate dueDate,

            // 1. Tiền phòng
            Double roomRentAmount,

            // 2. Điện
            Double electricityOldIndex,
            Double electricityNewIndex,
            Double electricityUsage,
            Double electricityUnitPrice,
            Double electricityAmount,
            String electricityMeterImageUrl,

            // 3. Nước
            WaterCalculationType waterCalculationType,
            String waterCalculationTypeDisplayName,
            Double waterOldIndex,
            Double waterNewIndex,
            Double waterUsage,
            Double waterUnitPrice,
            Double waterAmount,
            String waterMeterImageUrl,

            // 4. Dịch vụ
            Double internetAmount,
            Double garbageAmount,
            Integer parkingCount,
            Double parkingAmount,
            Double serviceAmount,
            Double otherAmount,
            String otherDescription,

            // 5. Giảm trừ
            Double discountAmount,
            String discountReason,

            // 6. Tổng
            Double totalAmount,

            // 7. Thanh toán
            InvoiceStatus status,
            String statusDisplayName,
            InvoicePaymentMethod paymentMethod,
            String paymentMethodDisplayName,
            String paymentReference,
            Instant paidAt,
            Double paidAmount,
            String paymentNotes,

            String notes,
            List<InvoiceAttachmentResponse> attachments,
            Instant createdAt,
            Instant updatedAt
    ) {}

    @Builder
    public record InvoiceAttachmentResponse(
            UUID id,
            String attachmentType,
            String fileName,
            String fileType,
            Long fileSize,
            Instant createdAt
    ) {}

    @Builder
    public record PreviousMeterIndexesResponse(
            UUID contractId,
            Integer previousMonth,
            Integer previousYear,
            Double electricityIndex,
            Double electricityUnitPrice,
            Double waterIndex,
            Double waterUnitPrice,
            WaterCalculationType waterCalculationType,
            Double monthlyRent,
            Double internetAmount,
            Double garbageAmount,
            Double serviceAmount
    ) {}

    @Builder
    public record VnpayInvoicePaymentResponse(
            String paymentUrl,
            String paymentReference,
            Long amount,
            Instant expiresAt
    ) {}
}
