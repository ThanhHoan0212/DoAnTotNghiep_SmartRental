package com.phongtro.backend.service;

import com.phongtro.backend.entity.*;
import com.phongtro.backend.repository.*;
import com.phongtro.backend.config.VnptSmartCaProperties;
import com.phongtro.backend.mapper.ContractMapper;
import com.phongtro.backend.service.impl.SmartCaServiceImpl;
import com.phongtro.backend.service.client.VnptSmartCaClient;
import com.phongtro.backend.dto.smartca.SmartCaConfirmRequest;
import jakarta.persistence.EntityManager;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.condition.EnabledIfEnvironmentVariable;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.orm.jpa.DataJpaTest;
import org.springframework.boot.test.autoconfigure.jdbc.AutoConfigureTestDatabase;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.boot.test.mock.mockito.MockBean;
import org.springframework.context.annotation.Import;
import org.springframework.data.domain.PageRequest;
import java.time.*;
import java.util.*;
import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.Mockito.*;
import static org.mockito.ArgumentMatchers.*;

// Opt-in only. Fixtures roll back; no remote API, notification, signing job, or real account is used.
@DataJpaTest(properties={"spring.jpa.hibernate.ddl-auto=validate", "spring.jpa.show-sql=false", "logging.level.org.hibernate.SQL=OFF", "logging.level.org.hibernate.orm.jdbc.bind=OFF"})
@AutoConfigureTestDatabase(replace=AutoConfigureTestDatabase.Replace.NONE)
@EnabledIfEnvironmentVariable(named="RUN_SMARTCA_DATABASE_TEST", matches="true")
@Import({SmartCaServiceImpl.class, ContractMapper.class, ContractPdfSigner.class, SigningCertificateValidator.class,VnptSmartCaProperties.class})
class SmartCaPersistenceIntegrationTest {
    @Autowired EntityManager entityManager;
    @Autowired SmartCaTransactionRepository transactions;
    @Autowired ContractSigningDocumentRepository documents;
    @Autowired SmartCaService signing;
    @Autowired VnptSmartCaProperties config;
    @MockBean VnptSmartCaClient provider;
    @MockBean NotificationService notifications;

    private User person(Role role) {
        var user=User.builder().email("signing-test-"+UUID.randomUUID()+"@example.invalid").passwordHash("unusable-test-password")
                .fullName("Synthetic test fixture").role(role).status(UserStatus.ACTIVE).build();
        user.setCreatedAt(Instant.now()); user.setUpdatedAt(Instant.now()); entityManager.persist(user); return user;
    }
    private SmartCaTransaction fixture() {
        var owner=person(Role.LANDLORD); var tenant=person(Role.TENANT);
        var room=Room.builder().landlord(owner).title("Synthetic signing test room").address("Test address").district("Test district")
                .price(3000000.).area(20.).status(RoomStatus.RESERVED).build();
        room.setCreatedAt(Instant.now()); room.setUpdatedAt(Instant.now()); entityManager.persist(room);
        var contract=Contract.builder().contractCode("HD-TEST-"+UUID.randomUUID()).tenant(tenant).landlord(owner).room(room)
                .startDate(LocalDate.now()).endDate(LocalDate.now().plusMonths(1)).monthlyRent(3000000.).depositAmount(3000000.)
                .status(ContractStatus.AWAITING_SIGNATURES).documentContent("Synthetic fixture; not a real agreement").build();
        contract.setCreatedAt(Instant.now()); contract.setUpdatedAt(Instant.now()); entityManager.persist(contract);
        contract.setDepositPaidAt(Instant.now()); contract.setSignatureDeadline(Instant.now().plusSeconds(3600));
        var txn=new SmartCaTransaction(); txn.setId("SP_CA_TEST_"+UUID.randomUUID()); txn.setContractId(contract.getId()); txn.setSignerId(tenant.getId());
        txn.setSignerIdentityHash(ContractDocument.hash("synthetic-identity")); txn.setContentHash(ContractDocument.hash(contract.getDocumentContent()));
        txn.setSourcePdfHash(ContractDocument.hash("source-pdf")); txn.setDocId("test-document"); txn.setProviderTransactionId("test-provider-id");
        txn.setStatus(SmartCaTransaction.Status.PENDING); txn.setSandbox(false); txn.setRequestedAt(Instant.now());
        txn.setExpiresAt(Instant.now().plusSeconds(300)); txn.setNextCheckAt(Instant.now().minusSeconds(1));
        txn.setPreparedPdf(new byte[]{0,1,2,-1}); txn.setSignedAttributes(new byte[]{3,4,5,-128});
        transactions.saveAndFlush(txn);
        var doc=new ContractSigningDocument(); doc.setContractId(contract.getId()); doc.setContentHash(txn.getContentHash());
        doc.setPdfData(new byte[]{9,8,7,0,-1}); doc.setUpdatedAt(Instant.now()); documents.saveAndFlush(doc);
        return txn;
    }
    @Test void persistedSigningBytesAndProviderIdSurviveClearingTheJpaSession() {
        var fixture=fixture(); String id=fixture.getId(); UUID contractId=fixture.getContractId(); entityManager.clear();
        var restored=transactions.findById(id).orElseThrow();
        assertArrayEquals(new byte[]{0,1,2,-1},restored.getPreparedPdf()); assertArrayEquals(new byte[]{3,4,5,-128},restored.getSignedAttributes());
        assertEquals("test-provider-id",restored.getProviderTransactionId()); assertEquals(contractId,transactions.findContractIdById(id).orElseThrow());
        assertArrayEquals(new byte[]{9,8,7,0,-1},documents.findById(contractId).orElseThrow().getPdfData());
        assertTrue(transactions.findDueIds(List.of(SmartCaTransaction.Status.PENDING),Instant.now(),PageRequest.of(0,100)).contains(id));
        entityManager.clear();
        assertEquals(1,transactions.reschedulePending(id,Instant.now().plusSeconds(60),List.of(SmartCaTransaction.Status.PENDING)));
        assertFalse(transactions.findDueIds(List.of(SmartCaTransaction.Status.PENDING),Instant.now(),PageRequest.of(0,100)).contains(id));
    }
    @Test void databaseRejectsTwoPendingRequestsForTheSameContract() {
        var first=fixture(); var duplicate=new SmartCaTransaction();
        duplicate.setId("SP_CA_TEST_"+UUID.randomUUID()); duplicate.setContractId(first.getContractId()); duplicate.setSignerId(first.getSignerId());
        duplicate.setSignerIdentityHash(first.getSignerIdentityHash()); duplicate.setContentHash(first.getContentHash());
        duplicate.setSourcePdfHash(first.getSourcePdfHash()); duplicate.setDocId("duplicate"); duplicate.setStatus(SmartCaTransaction.Status.PENDING);
        duplicate.setRequestedAt(Instant.now()); duplicate.setExpiresAt(Instant.now().plusSeconds(60));
        assertThrows(DataIntegrityViolationException.class,()->transactions.saveAndFlush(duplicate));
    }
    @Test void initiationKeepsProviderChangesOnManagedEntityAndBothPartiesCanCompleteAfterReload() {
        config.setSandboxMode(true);
        var fixture=fixture(); UUID contractId=fixture.getContractId();
        transactions.delete(fixture); transactions.flush(); entityManager.clear();
        var contract=entityManager.find(Contract.class,contractId);
        String tenantEmail=contract.getTenant().getEmail(), ownerEmail=contract.getLandlord().getEmail();
        when(provider.initiateSign(any(),any(),any(),any(),any(),any())).thenAnswer(inv->{
            var managed=transactions.findById(inv.getArgument(2)).orElseThrow();
            managed.setProviderTransactionId("provider-persisted-id"); transactions.saveAndFlush(managed);
            return new VnptSmartCaClient.SmartCaSignInitResult(true,managed.getId(),"PENDING_CONFIRMATION","test",true);
        });
        when(provider.confirmSign(any(),any(),any(),any(),any(),anyBoolean())).thenAnswer(inv->
                new VnptSmartCaClient.SmartCaConfirmResult(true,inv.getArgument(2),"SIGNED","test","SIMULATED-TEST","SIMULATED",null));
        var first=signing.initiateSigning(contractId,tenantEmail,null); entityManager.flush(); entityManager.clear();
        assertEquals("provider-persisted-id",transactions.findById(first.getTransactionId()).orElseThrow().getProviderTransactionId());
        signing.confirmSigning(contractId,tenantEmail,SmartCaConfirmRequest.builder().transactionId(first.getTransactionId()).sandboxConfirm(true).build());
        entityManager.flush(); entityManager.clear();
        var second=signing.initiateSigning(contractId,ownerEmail,null); entityManager.flush(); entityManager.clear();
        assertTrue(signing.confirmSigning(contractId,ownerEmail,SmartCaConfirmRequest.builder().transactionId(second.getTransactionId()).sandboxConfirm(true).build()).isContractCompleted());
        entityManager.flush(); entityManager.clear();
        assertEquals(ContractStatus.ACTIVE,entityManager.find(Contract.class,contractId).getStatus());
        assertEquals("SIGNED",signing.currentSigning(contractId,tenantEmail).getStatus());
    }
}
