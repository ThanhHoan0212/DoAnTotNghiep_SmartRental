package com.phongtro.backend.service;

import com.phongtro.backend.dto.invoice.InvoiceDtos.InvoiceSummaryResponse;
import com.phongtro.backend.dto.request.*;
import com.phongtro.backend.entity.*;
import com.phongtro.backend.mapper.ContractMapper;
import com.phongtro.backend.repository.*;
import com.phongtro.backend.service.impl.*;
import com.phongtro.backend.exception.AppException;
import org.junit.jupiter.api.*;
import java.time.*;
import java.util.*;
import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.Mockito.*;
import static org.mockito.ArgumentMatchers.*;

class ContractWorkflowRegressionTest {
    ContractRepository contracts = mock(ContractRepository.class);
    RoomRepository rooms = mock(RoomRepository.class);
    UserRepository users = mock(UserRepository.class);
    ContractMapper mapper = new ContractMapper();
    NotificationService notifications = mock(NotificationService.class);
    ContractServiceImpl service = new ContractServiceImpl(contracts, rooms, users, mapper, notifications, mock(ContractActivityLogService.class));
    User tenant = User.builder().id(UUID.randomUUID()).email("tenant@example.test").fullName("Tenant").role(Role.TENANT).isIdentityVerified(true).build();
    User owner = User.builder().id(UUID.randomUUID()).email("owner@example.test").fullName("Owner").role(Role.LANDLORD).build();
    Room room = Room.builder().id(UUID.randomUUID()).landlord(owner).price(4000000.).status(RoomStatus.RESERVED).title("Room").build();
    Contract c = Contract.builder().id(UUID.randomUUID()).contractCode("HD-TEST").tenant(tenant).landlord(owner).room(room)
            .status(ContractStatus.AWAITING_SIGNATURES).startDate(LocalDate.now()).endDate(LocalDate.now().plusMonths(6))
            .depositAmount(4000000.).monthlyRent(4000000.).depositPaidAt(Instant.now()).signatureDeadline(Instant.now().minusSeconds(1)).build();
    @BeforeEach void setup() {
        when(contracts.findById(c.getId())).thenReturn(Optional.of(c));
        when(contracts.save(any())).thenAnswer(inv -> inv.getArgument(0));
        when(users.findByEmail(tenant.getEmail())).thenReturn(Optional.of(tenant));
        when(users.findByEmail(owner.getEmail())).thenReturn(Optional.of(owner));
        when(rooms.findByIdForUpdate(room.getId())).thenReturn(Optional.of(room));
    }
    @Test void signingExpiryReleasesRoomButPreservesDepositAndPendingSettlement() {
        c.setTenantSignedAt(Instant.now());
        var closure = ContractClosure.builder().requestId(UUID.randomUUID()).requestedBy(tenant.getId()).status(ContractClosure.Status.PENDING)
                .kind(ContractClosure.Kind.CANCELLATION).refundType(ContractClosure.Refund.FULL).refundAmount(4000000.)
                .reason("Cancel").settlementNote("Agreed refund").build();
        c.getClosureRequests().add(closure);
        Instant paidAt = c.getDepositPaidAt();
        service.expireContract(c.getId());
        assertEquals(ContractStatus.SIGNING_EXPIRED, c.getStatus());
        assertEquals(RoomStatus.APPROVED, room.getStatus());
        assertEquals(paidAt, c.getDepositPaidAt());
        assertEquals(ContractClosure.Status.PENDING, closure.getStatus());
        service.respondClosure(c.getId(), closure.getRequestId(), RespondClosureRequest.builder().accepted(true).build(), owner.getEmail());
        assertEquals(ContractStatus.CANCELLED, c.getStatus());
        assertEquals(ContractClosure.Status.COMPLETED, closure.getStatus());
    }
    @Test void closureOfExpiredSigningDoesNotReleaseAnotherCustomersReservation() {
        c.setStatus(ContractStatus.SIGNING_EXPIRED);
        when(contracts.existsByRoomAndStatusInAndIdNot(eq(room), anyCollection(), eq(c.getId()))).thenReturn(true);
        var request = CreateClosureRequest.builder().reason("Please cancel").refundType(ContractClosure.Refund.FULL)
                .refundAmount(4000000.).settlementNote("Return deposit by agreement").build();
        service.requestClosure(c.getId(),request,tenant.getEmail());
        var closure = c.getClosureRequests().get(0);
        service.respondClosure(c.getId(),closure.getRequestId(),RespondClosureRequest.builder().accepted(true).build(),owner.getEmail());
        assertEquals(ContractStatus.CANCELLED,c.getStatus());
        assertEquals(RoomStatus.RESERVED,room.getStatus());
        verify(rooms,never()).save(any());
    }
    @Test void signingDeadlineDoesNotAffectActiveContractsAndIsCappedByLeaseEnd() {
        c.setStatus(ContractStatus.ACTIVE);
        service.expireContract(c.getId());
        assertEquals(ContractStatus.ACTIVE,c.getStatus());
        c.setSignatureDeadline(null); c.setEndDate(LocalDate.now(ZoneId.of("Asia/Ho_Chi_Minh")));
        Instant expected = c.getEndDate().plusDays(1).atStartOfDay(ZoneId.of("Asia/Ho_Chi_Minh")).toInstant();
        assertEquals(expected,ContractDocument.deadline(c));
    }
    @Test void debtExcludesDraftCancelledAndUnopenedDeposit() {
        c.setDepositPaidAt(null); c.setStatus(ContractStatus.PENDING);
        RentalInvoiceService invoices = mock(RentalInvoiceService.class);
        when(invoices.getInvoicesByContract(c.getId(),tenant.getEmail())).thenReturn(List.of(
                invoice(InvoiceStatus.DRAFT,5000000.),invoice(InvoiceStatus.CANCELLED,5000000.),
                invoice(InvoiceStatus.ISSUED,2000000.),invoice(InvoiceStatus.OVERDUE,1000000.),invoice(InvoiceStatus.PAID,3000000.)));
        var summary = new ContractActivityLogServiceImpl(mock(ContractActivityLogRepository.class),contracts,users,
                mock(RentalInvoiceRepository.class),invoices).getFinancialSummary(c.getId(),tenant.getEmail());
        assertEquals(6000000.,summary.totalInvoiceAmount());
        assertEquals(3000000.,summary.totalPaid());
        assertEquals(3000000.,summary.totalDebt());
        assertEquals(3,summary.totalInvoicesCount());
        assertEquals(2,summary.unpaidInvoicesCount());
    }
    @Test void debtUsesRecordedReceiptsWithoutOffsettingAnotherInvoice() {
        c.setDepositPaidAt(null);
        c.setStatus(ContractStatus.PENDING);
        RentalInvoiceService invoices = mock(RentalInvoiceService.class);
        var shortPaid = InvoiceSummaryResponse.builder().status(InvoiceStatus.REVIEW)
                .totalAmount(2450000.).paidAmount(1000000.).build();
        var overPaid = InvoiceSummaryResponse.builder().status(InvoiceStatus.REVIEW)
                .totalAmount(500000.).paidAmount(600000.).build();
        when(invoices.getInvoicesByContract(c.getId(),tenant.getEmail())).thenReturn(List.of(
                invoice(InvoiceStatus.OVERDUE,2450000.), shortPaid, overPaid));
        var summary = new ContractActivityLogServiceImpl(mock(ContractActivityLogRepository.class),contracts,users,
                mock(RentalInvoiceRepository.class),invoices).getFinancialSummary(c.getId(),tenant.getEmail());
        assertEquals(1600000.,summary.totalPaidInvoiceAmount());
        assertEquals(3900000.,summary.totalRemainingInvoiceAmount());
        assertEquals(3900000.,summary.totalDebt());
        assertEquals(2,summary.unpaidInvoicesCount());
    }
    @Test void depositMustBeWholeVndWithinPaymentGatewayRange() {
        room.setStatus(RoomStatus.APPROVED);
        for (double amount : new double[]{0,4999,5000.5,10000000000.,Double.NaN,Double.POSITIVE_INFINITY}) {
            var request = CreateContractRequest.builder().roomId(room.getId()).startDate(LocalDate.now()).endDate(LocalDate.now().plusMonths(1)).depositAmount(amount).build();
            assertThrows(AppException.class, () -> service.createContractRequest(request,tenant.getEmail()));
        }
        var request = CreateContractRequest.builder().roomId(room.getId()).startDate(LocalDate.now()).endDate(LocalDate.now().plusMonths(1)).depositAmount(5000.).build();
        var created = service.createContractRequest(request,tenant.getEmail());
        assertEquals(5000.,created.getDepositAmount());
        assertEquals(5,created.getPaymentDueDay());
    }
    private InvoiceSummaryResponse invoice(InvoiceStatus status, double amount) {
        return InvoiceSummaryResponse.builder().id(UUID.randomUUID()).status(status).totalAmount(amount)
                .paidAmount(status == InvoiceStatus.PAID ? amount : null).build();
    }
}
