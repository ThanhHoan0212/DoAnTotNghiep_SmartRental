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
    @Test void hostedDemoRequiresAnExplicitOptInAndThePinnedUatAuthority() {
        var settings = new VnptSmartCaProperties();
        var environment = new org.springframework.mock.env.MockEnvironment();
        environment.setActiveProfiles("prod");
        org.springframework.test.util.ReflectionTestUtils.setField(settings, "environment", environment);
        settings.setTrustedCaUatOnly(true);
        settings.setTrustedCaSha256("pinned");
        settings.setRevocationEnabled(false);
        assertFalse(settings.canUseUatAuthority());

        settings.setHostedUatEnabled(true);
        assertTrue(settings.hasValidHostedUatConfiguration());
        assertTrue(settings.canUseUatAuthority());
        assertTrue(settings.mustCheckRevocation());
        assertFalse(settings.isSandboxMode());

        settings.setBaseUrl("https://gwsca.vnpt.vn/sca/sp769");
        assertFalse(settings.hasValidHostedUatConfiguration());
        settings.setBaseUrl("https://rmgateway.vnptit.vn/sca/sp769");
        settings.setTrustedCaSha256("");
        assertFalse(settings.hasValidHostedUatConfiguration());
    }

    ContractRepository contracts = mock(ContractRepository.class);
    RoomRepository rooms = mock(RoomRepository.class);
    UserRepository users = mock(UserRepository.class);
    VnptSmartCaClient provider = mock(VnptSmartCaClient.class);
    ContractMapper mapper = new ContractMapper();
    NotificationService notifications = mock(NotificationService.class);
    VnptSmartCaProperties config = new VnptSmartCaProperties();
    SmartCaTransactionRepository transactions = mock(SmartCaTransactionRepository.class);
    ContractSigningDocumentRepository documents = mock(ContractSigningDocumentRepository.class);
    Map<String, SmartCaTransaction> transactionStore = new HashMap<>();
    Map<UUID, ContractSigningDocument> documentStore = new HashMap<>();
    SmartCaServiceImpl service = new SmartCaServiceImpl(contracts, rooms, users, provider, mapper, notifications, config, transactions, documents, new ContractPdfSigner(), new SigningCertificateValidator(config));
    User tenant = User.builder().id(UUID.randomUUID()).email("tenant@example.test").fullName("Tenant").role(Role.TENANT).build();
    User owner = User.builder().id(UUID.randomUUID()).email("owner@example.test").fullName("Owner").role(Role.LANDLORD).build();
    Room room = Room.builder().id(UUID.randomUUID()).landlord(owner).status(RoomStatus.RESERVED).build();
    Contract contract = Contract.builder().id(UUID.randomUUID()).contractCode("HD-TEST").tenant(tenant).landlord(owner).room(room)
            .status(ContractStatus.AWAITING_SIGNATURES).startDate(LocalDate.now()).endDate(LocalDate.now().plusMonths(6))
            .depositAmount(4000000.).monthlyRent(4000000.).depositPaidAt(Instant.now()).documentContent("Agreed immutable text")
            .signatureDeadline(Instant.now().plusSeconds(7200)).build();

    @BeforeEach void setup() {
        config.setSandboxMode(true);
        tenant.setStatus(UserStatus.ACTIVE); owner.setStatus(UserStatus.ACTIVE);
        when(transactions.findById(anyString())).thenAnswer(inv -> Optional.ofNullable(transactionStore.get(inv.getArgument(0))));
        when(transactions.findContractIdById(anyString())).thenAnswer(inv -> Optional.ofNullable(transactionStore.get(inv.getArgument(0))).map(SmartCaTransaction::getContractId));
        when(transactions.findByContractIdOrderByRequestedAtDesc(any())).thenAnswer(inv -> transactionStore.values().stream().filter(t -> t.getContractId().equals(inv.getArgument(0))).sorted(Comparator.comparing(SmartCaTransaction::getRequestedAt).reversed()).toList());
        when(transactions.save(any())).thenAnswer(inv -> { SmartCaTransaction t=inv.getArgument(0); transactionStore.put(t.getId(),t); return t; });
        when(transactions.saveAndFlush(any())).thenAnswer(inv -> { SmartCaTransaction t=inv.getArgument(0); transactionStore.put(t.getId(),t); return t; });
        when(documents.findById(any())).thenAnswer(inv -> Optional.ofNullable(documentStore.get(inv.getArgument(0))));
        when(documents.save(any())).thenAnswer(inv -> { ContractSigningDocument d=inv.getArgument(0); documentStore.put(d.getContractId(),d); return d; });
        when(documents.saveAndFlush(any())).thenAnswer(inv -> { ContractSigningDocument d=inv.getArgument(0); documentStore.put(d.getContractId(),d); return d; });
        when(contracts.findByIdForUpdate(contract.getId())).thenReturn(Optional.of(contract));
        when(users.findByEmail(tenant.getEmail())).thenReturn(Optional.of(tenant));
        when(users.findByEmail(owner.getEmail())).thenReturn(Optional.of(owner));
        when(users.findById(tenant.getId())).thenReturn(Optional.of(tenant));
        when(users.findById(owner.getId())).thenReturn(Optional.of(owner));
        when(rooms.findByIdForUpdate(room.getId())).thenReturn(Optional.of(room));
        when(contracts.save(any())).thenAnswer(inv -> inv.getArgument(0));
        when(provider.initiateSign(anyString(), anyString(), anyString(), anyString(), anyString(), any())).thenAnswer(inv ->
                new VnptSmartCaClient.SmartCaSignInitResult(true, inv.getArgument(2), "PENDING_CONFIRMATION", "demo", true));
        when(provider.confirmSign(anyString(), anyString(), anyString(), any(), any(), anyBoolean())).thenAnswer(inv ->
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
    @Test void previewDoesNotCreateSigningEvidenceOrReplaceStoredContent() throws Exception {
        when(contracts.findById(contract.getId())).thenReturn(Optional.of(contract));
        contract.setStatus(ContractStatus.PENDING);
        contract.setDocumentContent(null);
        contract.setDepositPaidAt(null);
        var info = service.documentInfo(contract.getId(), tenant.getEmail());
        assertEquals("DRAFT", info.get("mode"));
        assertTrue(info.get("draftContent").toString().contains("Điều 12."));
        try (var draft = org.apache.pdfbox.Loader.loadPDF(service.document(contract.getId(), owner.getEmail()))) {
            assertTrue(new org.apache.pdfbox.text.PDFTextStripper().getText(draft).contains("DỰ THẢO"));
        }
        assertNull(contract.getDocumentContent());
        assertTrue(documentStore.isEmpty());
        contract.setDocumentContent("Existing snapshot");
        assertFalse(service.documentInfo(contract.getId(), tenant.getEmail()).containsKey("draftContent"));
        try (var saved = org.apache.pdfbox.Loader.loadPDF(service.document(contract.getId(), owner.getEmail()))) {
            String text = new org.apache.pdfbox.text.PDFTextStripper().getText(saved);
            assertTrue(text.contains("Existing snapshot") && !text.contains("Điều 12."));
        }
    }
    @Test void simulatedPdfShowsOnlyConfirmedPartiesWithoutChangingSigningSource() throws Exception {
        when(contracts.findById(contract.getId())).thenReturn(Optional.of(contract));
        var id = initiate(tenant).getTransactionId();
        byte[] source = documentStore.get(contract.getId()).getPdfData().clone();
        confirm(tenant, id);
        try (var doc = org.apache.pdfbox.Loader.loadPDF(service.document(contract.getId(), owner.getEmail()))) {
            String text = new org.apache.pdfbox.text.PDFTextStripper().getText(doc);
            assertTrue(text.contains("Chưa ký") && text.contains("Tenant") && text.contains(id), text);
            assertFalse(text.contains("Owner"));
        }
        var second = initiate(owner).getTransactionId();
        confirm(owner, second);
        try (var doc = org.apache.pdfbox.Loader.loadPDF(service.document(contract.getId(), tenant.getEmail()))) {
            String text = new org.apache.pdfbox.text.PDFTextStripper().getText(doc);
            assertTrue(text.contains("Đã ký mô phỏng") && text.contains("Owner") && text.contains("Tenant"), text);
            assertTrue(text.contains("CHỮ KÝ BÊN A") && text.contains("CHỮ KÝ BÊN B"), text);
            assertTrue(text.contains(id) && text.contains(second), text);
            assertFalse(text.contains("Chưa ký"));
            assertTrue(doc.getSignatureDictionaries().isEmpty());
        }
        assertArrayEquals(source, documentStore.get(contract.getId()).getPdfData());
    }
    @Test void legacyReceiptPreservesTransactionIdsWithRepeatedLetters() throws Exception {
        when(contracts.findById(contract.getId())).thenReturn(Optional.of(contract));
        contract.setTenantSignedAt(Instant.now());
        contract.setTenantSignTxnId("SP_CA_468f1ecd-ffa8-4309-b77c-0043f499c448");
        try (var doc = org.apache.pdfbox.Loader.loadPDF(service.document(contract.getId(), tenant.getEmail()))) {
            String text = new org.apache.pdfbox.text.PDFTextStripper().getText(doc);
            assertTrue(text.contains(contract.getTenantSignTxnId()), text);
            assertTrue(text.contains("hồ sơ cũ"));
            assertTrue(doc.getSignatureDictionaries().isEmpty());
        }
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
    @Test void pendingRequestIsReusedAndOnlyOnePartyCanPrepareTheNextPdfRevision() {
        String first=initiate(tenant).getTransactionId();
        assertEquals(first,initiate(tenant).getTransactionId());
        assertThrows(AppException.class,()->initiate(owner));
        verify(provider,times(1)).initiateSign(any(),any(),any(),any(),any(),any());
    }
    @Test void localCancellationBlocksLateProviderCompletion() {
        String id=initiate(tenant).getTransactionId();
        service.cancelSigning(contract.getId(),tenant.getEmail(),id);
        assertEquals("CANCELLED",service.getSigningStatus(contract.getId(),tenant.getEmail(),id).getStatus());
        assertThrows(AppException.class,()->confirm(tenant,id));
        assertNull(contract.getTenantSignedAt());
        verify(provider,never()).checkSignStatus(any(),any(),any());
        assertNotEquals(id,initiate(tenant).getTransactionId());
    }
    @Test void requestExpiryAllowsAnotherPartyToStartWithoutApplyingLateSignature() {
        String id=initiate(tenant).getTransactionId(); transactionStore.get(id).setExpiresAt(Instant.now().minusSeconds(1));
        assertEquals("EXPIRED",service.getSigningStatus(contract.getId(),tenant.getEmail(),id).getStatus());
        assertNull(contract.getTenantSignedAt());
        assertNotNull(initiate(owner).getTransactionId());
        verify(provider,never()).checkSignStatus(any(),any(),any());
    }
    @Test void requestExpiringWhileProviderRespondsCannotApplyTheReturnedSignature() {
        String id=initiate(tenant).getTransactionId();
        when(provider.checkSignStatus(any(),any(),any())).thenAnswer(inv->{
            transactionStore.get(id).setExpiresAt(Instant.now().minusSeconds(1));
            return new VnptSmartCaClient.SmartCaStatusResult(true,id,"SIGNED","late","signature","serial","subject",true);
        });
        assertThrows(AppException.class,()->service.getSigningStatus(contract.getId(),tenant.getEmail(),id));
        assertNull(contract.getTenantSignedAt());
        assertEquals(0,documentStore.get(contract.getId()).getRevision());
        assertEquals(ContractStatus.AWAITING_SIGNATURES,contract.getStatus());
    }
    @Test void currentRequestSurvivesServiceRecreationAndPdfIsDownloadableByPartiesOnly() {
        String id=initiate(tenant).getTransactionId();
        service=new SmartCaServiceImpl(contracts,rooms,users,provider,mapper,notifications,config,transactions,documents,new ContractPdfSigner(),new SigningCertificateValidator(config));
        when(contracts.findById(contract.getId())).thenReturn(Optional.of(contract));
        assertEquals(id,service.currentSigning(contract.getId(),tenant.getEmail()).getTransactionId());
        assertTrue(service.document(contract.getId(),owner.getEmail()).length>100);
        User stranger=User.builder().id(UUID.randomUUID()).email("stranger@example.test").status(UserStatus.ACTIVE).role(Role.TENANT).build();
        when(users.findByEmail(stranger.getEmail())).thenReturn(Optional.of(stranger));
        assertThrows(AppException.class,()->service.document(contract.getId(),stranger.getEmail()));
        assertThrows(AppException.class,()->service.readingCopy(contract.getId(),stranger.getEmail()));
        assertThrows(AppException.class,()->service.readingCopy(contract.getId(),tenant.getEmail()));
    }
    @org.junit.jupiter.api.io.TempDir java.nio.file.Path temp;
    SigningTestCertificates.Identity tenantKey,ownerKey;
    void realSigning() throws Exception {
        config.setSandboxMode(false); config.setRevocationEnabled(false);
        var root=SigningTestCertificates.root(); tenantKey=SigningTestCertificates.leaf(root,"TEST-TENANT",2); ownerKey=SigningTestCertificates.leaf(root,"TEST-OWNER",3);
        var rootFile=temp.resolve("test-root.pem"); java.nio.file.Files.writeString(rootFile,SigningTestCertificates.pem(root.certificate())); config.setTrustedCertificatesPem(rootFile.toString());
        tenant.setIdentityVerified(true); tenant.setIdCardNumber("TEST-TENANT"); owner.setIdentityVerified(true); owner.setIdCardNumber("TEST-OWNER");
        when(provider.getCertificates(anyString())).thenAnswer(inv->{
            var key=inv.getArgument(0).equals("TEST-TENANT")?tenantKey:ownerKey;
            return List.of(SmartCaCertificateInfo.builder().serialNumber(key.certificate().getSerialNumber().toString(16)).status("OPERATIONAL")
                    .certificatePem(SigningTestCertificates.pem(key.certificate())).chainPem(SigningTestCertificates.pem(root.certificate())).build());
        });
        when(provider.initiateSign(any(),any(),any(),any(),any(),any())).thenAnswer(inv->new VnptSmartCaClient.SmartCaSignInitResult(true,inv.getArgument(2),"PENDING_CONFIRMATION","Awaiting app",false));
        when(provider.checkSignStatus(any(),any(),any())).thenAnswer(inv->{
            var txn=transactionStore.get(inv.getArgument(0)); var key=txn.getSignerId().equals(tenant.getId())?tenantKey:ownerKey;
            return new VnptSmartCaClient.SmartCaStatusResult(true,txn.getId(),"SIGNED","received",SigningTestCertificates.sign(key,txn.getSignedAttributes()),txn.getCertificateSerial(),txn.getCertificateSubject(),true);
        });
        when(contracts.findById(contract.getId())).thenReturn(Optional.of(contract));
    }
    @Test void realTwoPartyFlowVerifiesAndDownloadsTheSameSignedPdfAfterRestart() throws Exception {
        realSigning();
        String id=initiate(tenant).getTransactionId();
        service=new SmartCaServiceImpl(contracts,rooms,users,provider,mapper,notifications,config,transactions,documents,new ContractPdfSigner(),new SigningCertificateValidator(config));
        assertTrue(service.getSigningStatus(contract.getId(),tenant.getEmail(),id).isVerified());
        assertEquals(1,new ContractPdfSigner().verifyAll(service.document(contract.getId(),owner.getEmail())));
        String second=initiate(owner).getTransactionId();
        assertTrue(service.getSigningStatus(contract.getId(),owner.getEmail(),second).isContractCompleted());
        assertEquals(2,new ContractPdfSigner().verifyAll(service.document(contract.getId(),tenant.getEmail())));
        try (var doc = org.apache.pdfbox.Loader.loadPDF(service.document(contract.getId(), tenant.getEmail()))) {
            var fields = doc.getSignatureFields();
            assertEquals(2, fields.size());
            for (var field : fields) {
                var widget = field.getWidgets().get(0);
                assertTrue(widget.getRectangle().getWidth() > 0 && widget.isPrinted());
                assertNotNull(widget.getNormalAppearanceStream());
            }
            assertTrue(fields.get(0).getWidgets().get(0).getRectangle().getLowerLeftX()
                    > fields.get(1).getWidgets().get(0).getRectangle().getUpperRightX());
            new org.apache.pdfbox.rendering.PDFRenderer(doc).renderImage(doc.getNumberOfPages() - 1);
        }
        assertEquals(ContractStatus.ACTIVE,contract.getStatus()); assertEquals(RoomStatus.RENTED,room.getStatus());
        assertTrue(service.getSigningStatus(contract.getId(),tenant.getEmail(),id).isVerified());
        assertEquals("Agreed immutable text",contract.getDocumentContent());
    }
    @Test void readingCopyShowsConfirmedSignersWithoutReplacingSignedBytes() throws Exception {
        realSigning();
        String tenantId = initiate(tenant).getTransactionId();
        service.getSigningStatus(contract.getId(), tenant.getEmail(), tenantId);
        try (var doc = org.apache.pdfbox.Loader.loadPDF(service.readingCopy(contract.getId(), owner.getEmail()))) {
            String text = new org.apache.pdfbox.text.PDFTextStripper().getText(doc);
            assertTrue(text.contains("BẢN ĐỌC") && text.contains("Chưa ký") && text.contains(tenantId), text);
            assertTrue(doc.getSignatureDictionaries().isEmpty());
        }
        String ownerId = initiate(owner).getTransactionId();
        service.getSigningStatus(contract.getId(), owner.getEmail(), ownerId);
        byte[] original = service.document(contract.getId(), tenant.getEmail()).clone();
        try (var doc = org.apache.pdfbox.Loader.loadPDF(service.readingCopy(contract.getId(), tenant.getEmail()))) {
            String text = new org.apache.pdfbox.text.PDFTextStripper().getText(doc);
            assertTrue(text.contains(tenantId) && text.contains(ownerId) && text.contains("BẢN ĐỌC"), text);
            assertFalse(text.contains("Chưa ký"));
            assertTrue(doc.getSignatureDictionaries().isEmpty());
        }
        assertArrayEquals(original, service.document(contract.getId(), owner.getEmail()));
        contract.setDocumentContent("Changed");
        assertThrows(AppException.class, () -> service.readingCopy(contract.getId(), owner.getEmail()));
    }
    @Test void activeAgreementShowsBothSignaturesOnTheOriginalEvenWithoutAnnotations() throws Exception {
        realSigning();
        DepositFinalizer.apply(contract, room, "DEPOSIT-TEST");
        String first = initiate(owner).getTransactionId();
        service.getSigningStatus(contract.getId(), owner.getEmail(), first);
        var firstRevision = service.document(contract.getId(), tenant.getEmail());
        String second = initiate(tenant).getTransactionId();
        service.getSigningStatus(contract.getId(), tenant.getEmail(), second);
        assertEquals(ContractStatus.ACTIVE, contract.getStatus());
        var info = service.documentInfo(contract.getId(), owner.getEmail());
        assertEquals(true, info.get("integrityVerified"));
        assertEquals(true, info.get("signaturesVisible"));
        assertEquals(2, info.get("signatureCount"));
        var stored = documentStore.get(contract.getId());
        byte[] original = service.document(contract.getId(), tenant.getEmail());
        assertArrayEquals(stored.getPdfData(), original);
        assertArrayEquals(firstRevision, Arrays.copyOf(original, firstRevision.length));
        try (var doc = org.apache.pdfbox.Loader.loadPDF(original)) {
            assertEquals(2, doc.getSignatureDictionaries().size());
            var reader = new org.apache.pdfbox.text.PDFTextStripper();
            reader.setStartPage(doc.getNumberOfPages());
            String page = reader.getText(doc);
            for (String label : List.of("CHỮ KÝ BÊN A", "CHỮ KÝ BÊN B", "Owner", "Tenant", first, second)) {
                assertTrue(page.contains(label), page);
            }
        }
        // A stale signed file or a stale revision must never be offered as the full original.
        stored.setPdfData(firstRevision);
        assertThrows(AppException.class, () -> service.document(contract.getId(), owner.getEmail()));
        stored.setRevision(1);
        assertThrows(AppException.class, () -> service.documentInfo(contract.getId(), owner.getEmail()));
        assertThrows(AppException.class, () -> service.document(contract.getId(), tenant.getEmail()));
        assertThrows(AppException.class, () -> service.readingCopy(contract.getId(), tenant.getEmail()));
    }
    @Test void forgedRemoteSignatureCannotActivateOrModifyThePdf() throws Exception {
        realSigning(); String id=initiate(tenant).getTransactionId();
        byte[] before=service.document(contract.getId(),tenant.getEmail()).clone();
        var txn=transactionStore.get(id);
        doReturn(new VnptSmartCaClient.SmartCaStatusResult(true,id,"SIGNED","bad",SigningTestCertificates.sign(ownerKey,txn.getSignedAttributes()),txn.getCertificateSerial(),"",true))
                .when(provider).checkSignStatus(any(),any(),any());
        assertThrows(AppException.class,()->service.getSigningStatus(contract.getId(),tenant.getEmail(),id));
        assertNull(contract.getTenantSignedAt()); assertArrayEquals(before,service.document(contract.getId(),tenant.getEmail()));
        assertEquals(ContractStatus.AWAITING_SIGNATURES,contract.getStatus()); assertEquals(RoomStatus.RESERVED,room.getStatus());
    }
    @Test void backgroundReconciliationCompletesRealSignaturesWithoutAnOpenBrowser() throws Exception {
        realSigning(); String first=initiate(tenant).getTransactionId();
        service.refreshPendingSigning(first);
        assertNotNull(contract.getTenantSignedAt());
        assertEquals("SIGNED",service.currentSigning(contract.getId(),tenant.getEmail()).getStatus());
        String second=initiate(owner).getTransactionId();
        service.refreshPendingSigning(second);
        assertEquals(ContractStatus.ACTIVE,contract.getStatus());
        assertEquals(2,new ContractPdfSigner().verifyAll(service.document(contract.getId(),tenant.getEmail())));
        service.refreshPendingSigning(second);
        verify(provider,times(2)).checkSignStatus(any(),any(),any());
        verify(provider,never()).confirmSign(any(),any(),any(),any(),any(),anyBoolean());
    }
    @Test void backgroundReconciliationExpiresOrCancelsRequestsWithoutCallingProvider() {
        String id=initiate(tenant).getTransactionId(); var txn=transactionStore.get(id); txn.setSandbox(false);
        txn.setExpiresAt(Instant.now().minusSeconds(1)); service.refreshPendingSigning(id);
        assertEquals(SmartCaTransaction.Status.EXPIRED,txn.getStatus());
        String next=initiate(owner).getTransactionId(); var other=transactionStore.get(next); other.setSandbox(false);
        contract.setStatus(ContractStatus.CANCELLED); service.refreshPendingSigning(next);
        assertEquals(SmartCaTransaction.Status.CANCELLED,other.getStatus());
        verify(provider,never()).checkSignStatus(any(),any(),any());
    }
    @Test void backgroundNeverConfirmsSimulationAndPausesWhileCancellationIsPending() {
        String id=initiate(tenant).getTransactionId(); service.refreshPendingSigning(id);
        verify(provider,never()).checkSignStatus(any(),any(),any());
        var txn=transactionStore.get(id); txn.setSandbox(false);
        ContractClosure closure=new ContractClosure(); closure.setStatus(ContractClosure.Status.PENDING); contract.getClosureRequests().add(closure);
        var before=txn.getNextCheckAt(); service.refreshPendingSigning(id);
        assertEquals(SmartCaTransaction.Status.PENDING,txn.getStatus()); assertTrue(txn.getNextCheckAt().isAfter(before));
        verify(provider,never()).checkSignStatus(any(),any(),any());
    }
    @Test void capabilitiesDoNotAcceptAnExistingButInvalidCaFile() throws Exception {
        config.setSandboxMode(false); config.setSpId("test"); config.setSpPassword("test");
        var file=temp.resolve("invalid.pem"); java.nio.file.Files.writeString(file,"not a certificate"); config.setTrustedCertificatesPem(file.toString());
        assertEquals(false,service.capabilities().get("ready"));
        assertTrue(((List<?>)service.capabilities().get("issues")).contains("INVALID_TRUSTED_CA"));
        config.setTrustedCertificatesPem("bad\u0000path"); assertEquals(false,service.capabilities().get("ready"));
    }
}
