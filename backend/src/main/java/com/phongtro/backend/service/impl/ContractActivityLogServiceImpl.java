package com.phongtro.backend.service.impl;

import com.phongtro.backend.dto.contract.ContractDetailDtos.ContractActivityLogResponse;
import com.phongtro.backend.dto.contract.ContractDetailDtos.ContractFinancialSummaryResponse;
import com.phongtro.backend.dto.invoice.InvoiceDtos.InvoiceSummaryResponse;
import com.phongtro.backend.entity.*;
import com.phongtro.backend.exception.AppException;
import com.phongtro.backend.exception.ErrorCode;
import com.phongtro.backend.repository.ContractActivityLogRepository;
import com.phongtro.backend.repository.ContractRepository;
import com.phongtro.backend.repository.RentalInvoiceRepository;
import com.phongtro.backend.repository.UserRepository;
import com.phongtro.backend.service.ContractActivityLogService;
import com.phongtro.backend.service.RentalInvoiceService;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.Instant;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.List;
import java.util.UUID;

@Service
@RequiredArgsConstructor
@Slf4j
public class ContractActivityLogServiceImpl implements ContractActivityLogService {

    private final ContractActivityLogRepository activityLogRepository;
    private final ContractRepository contractRepository;
    private final UserRepository userRepository;
    private final RentalInvoiceRepository invoiceRepository;
    private final RentalInvoiceService invoiceService;

    @Override
    @Transactional
    public void logActivity(Contract contract, User actor, String actionType, String title, String description, String metadataJson) {
        if (contract == null) return;
        try {
            String actorName = actor != null ? actor.getFullName() : "Hệ thống SmartRental";
            String actorRole = actor != null ? actor.getRole().name() : "SYSTEM";

            ContractActivityLog logEntry = ContractActivityLog.builder()
                    .contract(contract)
                    .actor(actor)
                    .actorName(actorName)
                    .actorRole(actorRole)
                    .actionType(actionType != null ? actionType : "GENERAL_ACTION")
                    .title(title)
                    .description(description)
                    .metadataJson(metadataJson)
                    .createdAt(Instant.now())
                    .build();

            activityLogRepository.save(logEntry);
            log.info("Contract activity logged: [Contract {}] [{}] - {}", contract.getContractCode(), actionType, title);
        } catch (Exception e) {
            log.error("Failed to log contract activity: {}", e.getMessage(), e);
        }
    }

    @Override
    @Transactional
    public List<ContractActivityLogResponse> getContractActivities(UUID contractId, String userEmail) {
        Contract contract = getContract(contractId);
        User user = getUser(userEmail);
        checkAccess(contract, user);

        List<ContractActivityLog> logs = activityLogRepository.findByContractIdOrderByCreatedAtDesc(contractId);

        if (logs.isEmpty()) {
            backfillHistoricalActivities(contract);
            logs = activityLogRepository.findByContractIdOrderByCreatedAtDesc(contractId);
        }

        return logs.stream().map(this::toResponse).toList();
    }

    @Override
    @Transactional(readOnly = true)
    public ContractFinancialSummaryResponse getFinancialSummary(UUID contractId, String userEmail) {
        Contract contract = getContract(contractId);
        User user = getUser(userEmail);
        checkAccess(contract, user);

        Double depositAmount = contract.getDepositAmount() != null ? contract.getDepositAmount() : 0.0;
        Double monthlyRent = contract.getMonthlyRent() != null ? contract.getMonthlyRent() : 0.0;
        boolean depositPaid = contract.getDepositPaidAt() != null;

        String depositStatus = "NOT_PAID";
        if (depositPaid) {
            depositStatus = "PAID";
        } else if (contract.getStatus() == ContractStatus.AWAITING_DEPOSIT) {
            depositStatus = "PENDING";
        } else if (contract.getStatus() == ContractStatus.TERMINATED && contract.getClosureRequests() != null) {
            depositStatus = "SETTLED";
        }

        List<InvoiceSummaryResponse> invoices = invoiceService.getInvoicesByContract(contractId, userEmail).stream()
                .filter(inv -> inv.status() != InvoiceStatus.DRAFT && inv.status() != InvoiceStatus.CANCELLED)
                .toList();

        int totalInvoicesCount = invoices.size();
        int paidInvoicesCount = 0;
        int unpaidInvoicesCount = 0;
        double totalInvoiceAmount = 0.0;
        double totalPaidInvoiceAmount = 0.0;
        double totalRemainingInvoiceAmount = 0;
        Instant nextPaymentDueDate = null;

        for (InvoiceSummaryResponse inv : invoices) {
            double total = inv.totalAmount() != null ? inv.totalAmount() : 0.0;
            totalInvoiceAmount += total;

            // A legacy payment discrepancy must not cancel the balance of another invoice.
            double received = inv.paidAmount() == null ? 0 : inv.paidAmount();
            totalPaidInvoiceAmount += received;
            totalRemainingInvoiceAmount += Math.max(0, total - received);
            if (received >= total && (inv.status() == InvoiceStatus.PAID || inv.status() == InvoiceStatus.REVIEW)) {
                paidInvoicesCount++;
            } else {
                unpaidInvoicesCount++;
                if (inv.dueDate() != null) {
                    Instant dueInstant = inv.dueDate().atStartOfDay(java.time.ZoneId.of("Asia/Ho_Chi_Minh")).toInstant();
                    if (nextPaymentDueDate == null || dueInstant.isBefore(nextPaymentDueDate)) {
                        nextPaymentDueDate = dueInstant;
                    }
                }
            }
        }

        double depositPayable = depositPaid || contract.getStatus() == ContractStatus.AWAITING_DEPOSIT ? depositAmount : 0;
        double totalPayable = depositPayable + totalInvoiceAmount;
        double totalPaid = (depositPaid ? depositAmount : 0.0) + totalPaidInvoiceAmount;
        double totalDebt = totalRemainingInvoiceAmount + (depositPaid ? 0 : depositPayable);

        return ContractFinancialSummaryResponse.builder()
                .contractId(contract.getId())
                .contractCode(contract.getContractCode())
                .monthlyRent(monthlyRent)
                .depositAmount(depositAmount)
                .depositStatus(depositStatus)
                .depositPaidAt(contract.getDepositPaidAt())
                .paymentReference(contract.getPaymentReference())
                .totalInvoicesCount(totalInvoicesCount)
                .paidInvoicesCount(paidInvoicesCount)
                .unpaidInvoicesCount(unpaidInvoicesCount)
                .totalInvoiceAmount(totalInvoiceAmount)
                .totalPaidInvoiceAmount(totalPaidInvoiceAmount)
                .totalRemainingInvoiceAmount(totalRemainingInvoiceAmount)
                .totalPayable(totalPayable)
                .totalPaid(totalPaid)
                .totalDebt(totalDebt)
                .nextPaymentDueDate(nextPaymentDueDate)
                .invoices(invoices)
                .build();
    }

    private void backfillHistoricalActivities(Contract contract) {
        List<ContractActivityLog> backfills = new ArrayList<>();

        // 1. Tạo hợp đồng
        if (contract.getCreatedAt() != null) {
            backfills.add(ContractActivityLog.builder()
                    .contract(contract)
                    .actor(contract.getTenant())
                    .actorName(contract.getTenant() != null ? contract.getTenant().getFullName() : "Người thuê")
                    .actorRole("TENANT")
                    .actionType("CONTRACT_CREATED")
                    .title("Gửi yêu cầu thuê phòng")
                    .description(String.format("Người thuê đã gửi yêu cầu thuê phòng %s, thời hạn %s đến %s.",
                            contract.getRoom() != null ? contract.getRoom().getTitle() : "",
                            contract.getStartDate(), contract.getEndDate()))
                    .createdAt(contract.getCreatedAt())
                    .build());
        }

        // 2. Chấp thuận mở đặt cọc
        if (contract.getStatus() != ContractStatus.PENDING && contract.getCreatedAt() != null) {
            Instant approvedAt = contract.getCreatedAt().plusSeconds(600);
            backfills.add(ContractActivityLog.builder()
                    .contract(contract)
                    .actor(contract.getLandlord())
                    .actorName(contract.getLandlord() != null ? contract.getLandlord().getFullName() : "Chủ nhà")
                    .actorRole("LANDLORD")
                    .actionType("DEPOSIT_OPENED")
                    .title("Chấp nhận yêu cầu thuê & mở đặt cọc")
                    .description(String.format("Chủ nhà đã phê duyệt yêu cầu thuê phòng. Số tiền đặt cọc yêu cầu: %,.0f VNĐ.",
                            contract.getDepositAmount()))
                    .createdAt(approvedAt)
                    .build());
        }

        // 3. Đặt cọc thành công
        if (contract.getDepositPaidAt() != null) {
            backfills.add(ContractActivityLog.builder()
                    .contract(contract)
                    .actor(contract.getTenant())
                    .actorName(contract.getTenant() != null ? contract.getTenant().getFullName() : "Người thuê")
                    .actorRole("TENANT")
                    .actionType("DEPOSIT_PAID")
                    .title("Đặt cọc thành công qua VNPAY")
                    .description(String.format("Người thuê đã thanh toán đủ tiền đặt cọc %,.0f VNĐ qua cổng VNPAY (Mã GD: %s).",
                            contract.getDepositAmount(),
                            contract.getPaymentReference() != null ? contract.getPaymentReference() : "VNPAY"))
                    .createdAt(contract.getDepositPaidAt())
                    .build());
        }

        // 4. Ký số SmartCA Người thuê
        if (contract.getTenantSignedAt() != null) {
            backfills.add(ContractActivityLog.builder()
                    .contract(contract)
                    .actor(contract.getTenant())
                    .actorName(contract.getTenant() != null ? contract.getTenant().getFullName() : "Người thuê")
                    .actorRole("TENANT")
                    .actionType("SIGNED_SMARTCA")
                    .title("Người thuê ký số VNPT SmartCA")
                    .description(String.format("Người thuê đã hoàn tất ký số điện tử SmartCA (Serial: %s, Txn: %s).",
                            contract.getTenantCertSerial() != null ? contract.getTenantCertSerial() : "VNPT-CA",
                            contract.getTenantSignTxnId() != null ? contract.getTenantSignTxnId() : ""))
                    .createdAt(contract.getTenantSignedAt())
                    .build());
        }

        // 5. Ký số SmartCA Chủ nhà
        if (contract.getLandlordSignedAt() != null) {
            backfills.add(ContractActivityLog.builder()
                    .contract(contract)
                    .actor(contract.getLandlord())
                    .actorName(contract.getLandlord() != null ? contract.getLandlord().getFullName() : "Chủ nhà")
                    .actorRole("LANDLORD")
                    .actionType("SIGNED_SMARTCA")
                    .title("Chủ nhà ký số VNPT SmartCA")
                    .description(String.format("Chủ nhà đã hoàn tất ký số điện tử SmartCA (Serial: %s, Txn: %s).",
                            contract.getLandlordCertSerial() != null ? contract.getLandlordCertSerial() : "VNPT-CA",
                            contract.getLandlordSignTxnId() != null ? contract.getLandlordSignTxnId() : ""))
                    .createdAt(contract.getLandlordSignedAt())
                    .build());
        }

        // 6. Kích hoạt hiệu lực
        if (contract.getActivatedAt() != null) {
            backfills.add(ContractActivityLog.builder()
                    .contract(contract)
                    .actorName("Hệ thống SmartRental")
                    .actorRole("SYSTEM")
                    .actionType("ACTIVATED")
                    .title("Hợp đồng chính thức có hiệu lực")
                    .description(String.format("Hợp đồng %s đã hoàn tất ký số hai bên và chính thức có hiệu lực pháp lý.",
                            contract.getContractCode()))
                    .createdAt(contract.getActivatedAt())
                    .build());
        }

        // 7. Yêu cầu chấm dứt nếu có
        if (contract.getClosureRequests() != null && !contract.getClosureRequests().isEmpty()) {
            for (ContractClosure closure : contract.getClosureRequests()) {
                backfills.add(ContractActivityLog.builder()
                        .contract(contract)
                        .actorName(closure.getRequestedBy() != null && closure.getRequestedBy().equals(contract.getTenant().getId())
                                ? contract.getTenant().getFullName() : contract.getLandlord().getFullName())
                        .actorRole(closure.getRequestedBy() != null && closure.getRequestedBy().equals(contract.getTenant().getId())
                                ? "TENANT" : "LANDLORD")
                        .actionType("CLOSURE_REQUESTED")
                        .title("Gửi yêu cầu chấm dứt / thanh lý hợp đồng")
                        .description(String.format("Lý do: %s. Ngày kết thúc đề xuất: %s. Hoàn cọc: %,.0f VNĐ.",
                                closure.getReason(), closure.getRequestedEndDate(), closure.getRefundAmount()))
                        .createdAt(closure.getRequestedAt())
                        .build());

                if (closure.getRespondedAt() != null) {
                    backfills.add(ContractActivityLog.builder()
                            .contract(contract)
                            .actorName(closure.getRespondedBy() != null && closure.getRespondedBy().equals(contract.getLandlord().getId())
                                    ? contract.getLandlord().getFullName() : contract.getTenant().getFullName())
                            .actorRole(closure.getRespondedBy() != null && closure.getRespondedBy().equals(contract.getLandlord().getId())
                                    ? "LANDLORD" : "TENANT")
                            .actionType("CLOSURE_RESPONDED")
                            .title(closure.getStatus() == ContractClosure.Status.ACCEPTED ? "Chấp thuận chấm dứt hợp đồng" : "Từ chối yêu cầu chấm dứt")
                            .description(closure.getResponseReason() != null ? closure.getResponseReason() : "Đã phản hồi yêu cầu chấm dứt.")
                            .createdAt(closure.getRespondedAt())
                            .build());
                }
            }
        }

        backfills.sort(Comparator.comparing(ContractActivityLog::getCreatedAt));
        activityLogRepository.saveAll(backfills);
    }

    private ContractActivityLogResponse toResponse(ContractActivityLog log) {
        return ContractActivityLogResponse.builder()
                .id(log.getId())
                .contractId(log.getContract().getId())
                .actorId(log.getActor() != null ? log.getActor().getId() : null)
                .actorName(log.getActorName())
                .actorRole(log.getActorRole())
                .actionType(log.getActionType())
                .title(log.getTitle())
                .description(log.getDescription())
                .metadataJson(log.getMetadataJson())
                .createdAt(log.getCreatedAt())
                .build();
    }

    private Contract getContract(UUID id) {
        return contractRepository.findById(id)
                .orElseThrow(() -> new AppException(ErrorCode.RESOURCE_NOT_FOUND, "Không tìm thấy hợp đồng."));
    }

    private User getUser(String email) {
        return userRepository.findByEmail(email)
                .orElseThrow(() -> new AppException(ErrorCode.USER_NOT_FOUND, "Không tìm thấy người dùng."));
    }

    private void checkAccess(Contract contract, User user) {
        boolean isParty = contract.getTenant().getId().equals(user.getId()) || contract.getLandlord().getId().equals(user.getId());
        if (!isParty && user.getRole() != Role.ADMIN) {
            throw new AppException(ErrorCode.UNAUTHORIZED, "Bạn không có quyền truy cập hợp đồng này.");
        }
    }
}
