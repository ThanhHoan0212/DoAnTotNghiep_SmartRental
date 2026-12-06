package com.phongtro.backend.service;

import com.phongtro.backend.config.VnptSmartCaProperties;
import com.phongtro.backend.dto.smartca.*;
import com.phongtro.backend.entity.*;
import com.phongtro.backend.exception.AppException;
import com.phongtro.backend.mapper.ContractMapper;
import com.phongtro.backend.repository.*;
import com.phongtro.backend.service.client.VnptSmartCaClient;
import com.phongtro.backend.service.impl.SmartCaServiceImpl;
import org.junit.jupiter.api.*;
import java.time.*;
import java.util.*;
import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.Mockito.*;
import static org.mockito.ArgumentMatchers.*;

class SmartCaServiceTest {
    ContractRepository contracts = mock(ContractRepository.class);
    RoomRepository rooms = mock(RoomRepository.class);
    UserRepository users = mock(UserRepository.class);
    VnptSmartCaClient provider = mock(VnptSmartCaClient.class);
    ContractMapper mapper = new ContractMapper();
    NotificationService notifications = mock(NotificationService.class);
    VnptSmartCaProperties config = new VnptSmartCaProperties();
    SmartCaServiceImpl service = new SmartCaServiceImpl(contracts, rooms, users, provider, mapper, notifications, config);
    User tenant = User.builder().id(UUID.randomUUID()).email("tenant@example.test").fullName("Tenant").role(Role.TENANT).build();
    User owner = User.builder().id(UUID.randomUUID()).email("owner@example.test").fullName("Owner").role(Role.LANDLORD).build();
    Room room = Room.builder().id(UUID.randomUUID()).landlord(owner).status(RoomStatus.RESERVED).build();
    Contract contract = Contract.builder().id(UUID.randomUUID()).contractCode("HD-TEST").tenant(tenant).landlord(owner).room(room)
            .status(ContractStatus.AWAITING_SIGNATURES).startDate(LocalDate.now()).endDate(LocalDate.now().plusMonths(6))
            .depositAmount(4000000.).monthlyRent(4000000.).depositPaidAt(Instant.now()).documentContent("Agreed immutable text")
            .signatureDeadline(Instant.now().plusSeconds(7200)).build();

    @BeforeEach void setup() {
        config.setSandboxMode(true);
        when(contracts.findByIdForUpdate(contract.getId())).thenReturn(Optional.of(contract));
        when(users.findByEmail(tenant.getEmail())).thenReturn(Optional.of(tenant));
        when(users.findByEmail(owner.getEmail())).thenReturn(Optional.of(owner));
        when(rooms.findByIdForUpdate(room.getId())).thenReturn(Optional.of(room));
        when(contracts.save(any())).thenAnswer(inv -> inv.getArgument(0));
        when(provider.initiateSign(anyString(), anyString(), anyString(), anyString(), anyString(), any())).thenAnswer(inv ->
                new VnptSmartCaClient.SmartCaSignInitResult(true, inv.getArgument(2), "PENDING_CONFIRMATION", "demo", true));
        when(provider.confirmSign(anyString(), anyString(), anyString(), any(), anyString(), anyBoolean())).thenAnswer(inv ->
                new VnptSmartCaClient.SmartCaConfirmResult(true, inv.getArgument(2), "SIGNED", "ok", "signature", "serial", "subject"));
    }
    SmartCaInitiateResponse initiate(User user) { return service.initiateSigning(contract.getId(), user.getEmail(), null); }
    SmartCaStatusResponse confirm(User user, String txn) {
        return service.confirmSigning(contract.getId(), user.getEmail(), SmartCaConfirmRequest.builder().transactionId(txn).sandboxConfirm(true).build());
    }
    @Test void bothPartiesSignTheSameUnchangedDocumentAndRetryIsIdempotent() {
        String original = contract.getDocumentContent();
        String tenantTxn = initiate(tenant).getTransactionId();
        confirm(tenant, tenantTxn);
        assertEquals(ContractStatus.AWAITING_SIGNATURES, contract.getStatus());
        assertEquals(original, contract.getDocumentContent());
        String ownerTxn = initiate(owner).getTransactionId();
        assertTrue(confirm(owner, ownerTxn).isContractCompleted());
        assertEquals(ContractStatus.ACTIVE, contract.getStatus());
        assertEquals(RoomStatus.RENTED, room.getStatus());
        assertEquals(ContractDocument.hash(original), contract.getTenantSignHash());
        assertEquals(contract.getTenantSignHash(), contract.getLandlordSignHash());
        assertEquals(original, contract.getDocumentContent());
        Instant activated = contract.getActivatedAt();
        assertTrue(confirm(tenant, tenantTxn).isContractCompleted());
        assertEquals(activated, contract.getActivatedAt());
        verify(provider, times(2)).confirmSign(any(), any(), any(), any(), any(), anyBoolean());
    }
    @Test void cannotConfirmSomeoneElsesOrAnotherContractsTransaction() {
        String txn = initiate(tenant).getTransactionId();
        assertThrows(AppException.class, () -> confirm(owner, txn));
        assertThrows(AppException.class, () -> confirm(tenant, "other-transaction"));
        verify(provider, never()).confirmSign(any(), any(), any(), any(), any(), anyBoolean());
    }
    @Test void cannotReviveCancelledOrExpiredContractThroughConfirmOrPolling() {
        String txn = initiate(tenant).getTransactionId();
        for (ContractStatus status : List.of(ContractStatus.CANCELLED, ContractStatus.SIGNING_EXPIRED, ContractStatus.EXPIRED, ContractStatus.REJECTED)) {
            contract.setStatus(status);
            assertThrows(AppException.class, () -> confirm(tenant, txn));
            assertThrows(AppException.class, () -> service.getSigningStatus(contract.getId(), tenant.getEmail(), txn));
            assertEquals(status, contract.getStatus());
        }
        assertNull(contract.getTenantSignedAt());
        verify(provider, never()).checkSignStatus(any(), any(), any());
    }
    @Test void pendingCancellationBlocksInitConfirmAndPolling() {
        String txn = initiate(tenant).getTransactionId();
        contract.getClosureRequests().add(ContractClosure.builder().requestId(UUID.randomUUID()).status(ContractClosure.Status.PENDING)
                .kind(ContractClosure.Kind.CANCELLATION).requestedBy(owner.getId()).build());
        assertThrows(AppException.class, () -> initiate(owner));
        assertThrows(AppException.class, () -> confirm(tenant, txn));
        assertThrows(AppException.class, () -> service.getSigningStatus(contract.getId(), tenant.getEmail(), txn));
    }
    @Test void changedContentOrExpiredDeadlineBlocksConfirmation() {
        String txn = initiate(tenant).getTransactionId();
        contract.setDocumentContent("Different text");
        assertThrows(AppException.class, () -> confirm(tenant, txn));
        contract.setDocumentContent("Agreed immutable text");
        contract.setSignatureDeadline(Instant.now().minusSeconds(1));
        assertThrows(AppException.class, () -> confirm(tenant, txn));
        verify(provider, never()).confirmSign(any(), any(), any(), any(), any(), anyBoolean());
    }
    @Test void releasedRoomBlocksConfirmation() {
        String txn = initiate(tenant).getTransactionId();
        room.setStatus(RoomStatus.APPROVED);
        assertThrows(AppException.class, () -> confirm(tenant, txn));
    }
    @Test void disabledSandboxOrProfileMismatchCannotSign() {
        String txn = initiate(tenant).getTransactionId();
        config.setSandboxMode(false);
        assertThrows(AppException.class, () -> confirm(tenant, txn));
        config.setSandboxMode(true);
        assertThrows(AppException.class, () -> service.initiateSigning(contract.getId(), owner.getEmail(),
                SmartCaInitiateRequest.builder().idCardNumber("Someone else's identity").build()));
    }
    @Test void incompleteProviderProofAndWrongReturnedTransactionDoNotRecordSignature() {
        String txn = initiate(tenant).getTransactionId();
        when(provider.confirmSign(any(), any(), any(), any(), any(), anyBoolean())).thenReturn(
                new VnptSmartCaClient.SmartCaConfirmResult(true, txn, "SIGNED", "ok", "", "serial", "subject"));
        assertThrows(AppException.class, () -> confirm(tenant, txn));
        assertNull(contract.getTenantSignedAt());
        when(provider.confirmSign(any(), any(), any(), any(), any(), anyBoolean())).thenReturn(
                new VnptSmartCaClient.SmartCaConfirmResult(true, "wrong", "SIGNED", "ok", "signature", "serial", "subject"));
        assertThrows(AppException.class, () -> confirm(tenant, txn));
    }
    @Test void pollingSignedResultAlsoUsesTheImmutableDocument() {
        String txn = initiate(tenant).getTransactionId();
        when(provider.checkSignStatus(any(), any(), any())).thenReturn(new VnptSmartCaClient.SmartCaStatusResult(true, txn, "SIGNED", "ok", "signature", "serial", "subject", true));
        assertEquals("SIGNED", service.getSigningStatus(contract.getId(), tenant.getEmail(), txn).getStatus());
        assertEquals("Agreed immutable text", contract.getDocumentContent());
        assertEquals(ContractStatus.AWAITING_SIGNATURES, contract.getStatus());
    }
    @Test void oldSignatureWithoutContentHashCannotBeMixedWithNewSigning() {
        contract.setTenantSignedAt(Instant.now());
        assertThrows(AppException.class, () -> initiate(owner));
        verifyNoInteractions(provider);
    }
}
