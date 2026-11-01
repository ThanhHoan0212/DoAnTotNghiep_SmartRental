package com.phongtro.backend.dto.contract;

import com.phongtro.backend.dto.invoice.InvoiceDtos.InvoiceSummaryResponse;
import lombok.Builder;

import java.time.Instant;
import java.util.List;
import java.util.UUID;

public class ContractDetailDtos {

    @Builder
    public record ContractActivityLogResponse(
            UUID id,
            UUID contractId,
            UUID actorId,
            String actorName,
            String actorRole,
            String actionType,
            String title,
            String description,
            String metadataJson,
            Instant createdAt
    ) {}

    @Builder
    public record ContractFinancialSummaryResponse(
            UUID contractId,
            String contractCode,
            Double monthlyRent,
            Double depositAmount,
            String depositStatus,
            Instant depositPaidAt,
            String paymentReference,
            int totalInvoicesCount,
            int paidInvoicesCount,
            int unpaidInvoicesCount,
            Double totalInvoiceAmount,
            Double totalPaidInvoiceAmount,
            Double totalRemainingInvoiceAmount,
            Double totalPayable,
            Double totalPaid,
            Double totalDebt,
            Instant nextPaymentDueDate,
            List<InvoiceSummaryResponse> invoices
    ) {}
}
