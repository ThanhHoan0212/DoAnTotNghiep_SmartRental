package com.phongtro.backend.service.impl;

import com.phongtro.backend.config.VnptSmartCaProperties;
import com.phongtro.backend.dto.smartca.*;
import com.phongtro.backend.dto.notification.NotificationDtos.SendNotificationCommand;
import com.phongtro.backend.entity.*;
import com.phongtro.backend.exception.*;
import com.phongtro.backend.mapper.ContractMapper;
import com.phongtro.backend.repository.*;
import com.phongtro.backend.service.*;
import com.phongtro.backend.service.client.VnptSmartCaClient;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import java.time.*;
import java.util.*;
import static com.phongtro.backend.entity.SmartCaTransaction.Status;

@Service @RequiredArgsConstructor
public class SmartCaServiceImpl implements SmartCaService {
    private final ContractRepository contractRepository;
    private final RoomRepository roomRepository;
    private final UserRepository userRepository;
    private final VnptSmartCaClient vnptSmartCaClient;
    private final ContractMapper contractMapper;
    private final NotificationService notificationService;
    private final VnptSmartCaProperties signingConfig;
    private final SmartCaTransactionRepository transactions;
    private final ContractSigningDocumentRepository documents;
    private final ContractPdfSigner pdf;
    private final SigningCertificateValidator certificates;

    @Override @Transactional
    public SmartCaInitiateResponse initiateSigning(UUID id,String email,SmartCaInitiateRequest request) {
        Contract c=getContractById(id); User user=getUserByEmail(email); boolean tenant=requireParty(c,user);
        requireSigningState(c);
        if (signedAt(c,tenant)!=null) throw invalid("Bạn đã hoàn tất bước ký hợp đồng này.");
        String identity=signerIdentity(user);
        if (request!=null && request.getIdCardNumber()!=null && !request.getIdCardNumber().isBlank() && !identity.equals(request.getIdCardNumber().trim()))
            throw invalid("Thông tin người ký phải khớp hồ sơ đã xác thực.");
        for (var previous : transactions.findByContractIdOrderByRequestedAtDesc(id)) if (previous.pending()) {
            if (!previous.getExpiresAt().isAfter(Instant.now())) { previous.setStatus(Status.EXPIRED); transactions.saveAndFlush(previous); }
            else {
                if (previous.getSignerId().equals(user.getId())) { requireTransaction(c,user,previous.getId()); return initiateResponse(c,user,previous); }
                throw invalid("Bên còn lại đang có yêu cầu ký. Vui lòng chờ yêu cầu đó hoàn tất hoặc hết hạn trước khi ký tiếp.");
            }
        }
        boolean sandbox=signingConfig.isSandboxMode();
        boolean hostedUat=signingConfig.isHostedUat();
        ContractSigningDocument document=documents.findById(id).orElse(null);
        boolean newSigningDocument=document==null || document.isSandbox()!=sandbox || document.isHostedUat()!=hostedUat;
        if ((c.getTenantSignedAt()!=null || c.getLandlordSignedAt()!=null) && newSigningDocument)
            throw invalid("Hợp đồng đã có chữ ký từ môi trường khác. Vui lòng dùng hợp đồng mẫu mới để thử ký SmartCA Demo.");
        if (document!=null && !document.getContentHash().equals(c.getDocumentHash())) throw invalid("Nội dung hợp đồng khác bản PDF đã chuẩn bị.");
        if (newSigningDocument) {
            document=new ContractSigningDocument(); document.setContractId(id); document.setContentHash(c.getDocumentHash());
            document.setSandbox(sandbox); document.setHostedUat(hostedUat); document.setRevision(0);
            document.setPdfData(pdf.render(c.getContractCode(),c.getDocumentContent(),sandbox,hostedUat));
            document.setUpdatedAt(Instant.now()); document=documents.saveAndFlush(document);
        }
        var txn=new SmartCaTransaction(); txn.setId("SP_CA_"+UUID.randomUUID()); txn.setContractId(id); txn.setSignerId(user.getId());
        txn.setSignerIdentityHash(ContractDocument.hash(identity)); txn.setContentHash(c.getDocumentHash());
        txn.setSourcePdfHash(ContractPdfSigner.hex(ContractPdfSigner.sha256(document.getPdfData()))); txn.setPdfRevision(document.getRevision());
        txn.setDocId(c.getContractCode()+"-R"+(document.getRevision()+1)+"-"+(tenant?"TENANT":"LANDLORD"));
        txn.setStatus(Status.INITIATING); txn.setSandbox(sandbox); txn.setRequestedAt(Instant.now());
        txn.setNextCheckAt(Instant.now().plusSeconds(5));
        txn.setExpiresAt(min(ContractDocument.deadline(c),Instant.now().plusSeconds(Math.max(1,Math.min(30,signingConfig.getTransactionMinutes()))*60L)));
        String dataHash=c.getDocumentHash();
        if (!sandbox) {
            var available=vnptSmartCaClient.getCertificates(identity);
            String requested=request==null?null:request.getSerialNumber();
            var selected=available.stream().filter(this::activeCertificate).filter(cert -> requested==null || requested.isBlank()
                    || SigningCertificateValidator.normalizeSerial(cert.getSerialNumber()).equals(SigningCertificateValidator.normalizeSerial(requested))).findFirst()
                    .orElseThrow(()->invalid("Chưa có chứng thư số phù hợp. Vui lòng cấp và kích hoạt chứng thư trên SmartCA trước khi ký."));
            var cert=certificates.validate(selected.getCertificatePem(),selected.getChainPem(),selected.getSerialNumber(),identity);
            var prepared=pdf.prepare(document.getPdfData(),cert,txn.getRequestedAt(),tenant,user.getFullName(),txn.getId(),hostedUat);
            txn.setPreparedPdf(prepared.pdf()); txn.setSignedAttributes(prepared.attributes()); dataHash=prepared.hash();
            txn.setCertificatePem(selected.getCertificatePem()); txn.setChainPem(selected.getChainPem());
            txn.setCertificateSerial(selected.getSerialNumber()); txn.setCertificateSubject(cert.getSubjectX500Principal().getName());
        }
        txn=transactions.saveAndFlush(txn);
        var result=vnptSmartCaClient.initiateSign(identity,user.getFullName(),txn.getId(),txn.getDocId(),dataHash,txn.getCertificateSerial());
        if (!txn.getId().equals(result.transactionId()) || result.isSandbox()!=sandbox) throw invalid("Kết quả khởi tạo SmartCA không khớp yêu cầu.");
        txn.setStatus(result.success()?Status.PENDING:Status.FAILED); txn.setMessage(result.message()); transactions.save(txn);
        if (tenant) { c.setTenantSignTxnId(txn.getId()); c.setTenantSignHash(c.getDocumentHash()); c.setTenantSignatureSandbox(sandbox); }
        else { c.setLandlordSignTxnId(txn.getId()); c.setLandlordSignHash(c.getDocumentHash()); c.setLandlordSignatureSandbox(sandbox); }
        contractRepository.save(c); return initiateResponse(c,user,txn);
    }
    @Override @Transactional
    public SmartCaStatusResponse confirmSigning(UUID id,String email,SmartCaConfirmRequest request) {
        Contract c=getContractById(id); User user=getUserByEmail(email); boolean tenant=requireParty(c,user);
        SmartCaTransaction txn=requireTransaction(c,user,request.getTransactionId());
        if (signedAt(c,tenant)!=null) return signedResponse(c,tenant,txn);
        requireSigningState(c); requirePending(txn);
        if (!txn.isSandbox() || !signingConfig.isSandboxMode() || !request.isSandboxConfirm())
            throw invalid("Yêu cầu ký thật cần được bạn xác nhận trên ứng dụng SmartCA. SmartRental không nhận mã PIN hoặc mật khẩu SmartCA.");
        var result=vnptSmartCaClient.confirmSign(signerIdentity(user),user.getFullName(),txn.getId(),null,null,true);
        if (!txn.getId().equals(result.transactionId())) throw invalid("Kết quả ký không khớp giao dịch.");
        if (result.success() && "SIGNED".equals(result.status())) return applySignature(c,user,tenant,txn,result.signatureValue(),result.certSerial());
        return pendingResponse(c,txn,result.status(),result.message());
    }
    @Override @Transactional
    public SmartCaStatusResponse getSigningStatus(UUID id,String email,String transactionId) {
        Contract c=getContractById(id); User user=getUserByEmail(email); boolean tenant=requireParty(c,user);
        var txn=requireTransaction(c,user,transactionId);
        if (signedAt(c,tenant)!=null) return signedResponse(c,tenant,txn);
        requireSigningState(c);
        if (!txn.pending()) return pendingResponse(c,txn,txn.getStatus().name(),txn.getMessage());
        if (!txn.getExpiresAt().isAfter(Instant.now())) { txn.setStatus(Status.EXPIRED); transactions.save(txn); return pendingResponse(c,txn,"EXPIRED","Yêu cầu ký đã hết hạn. Bạn có thể tạo yêu cầu mới."); }
        if (txn.isSandbox() && !signingConfig.isSandboxMode()) throw invalid("Chế độ mô phỏng đã tắt. Vui lòng tạo lại yêu cầu ký.");
        var result=vnptSmartCaClient.checkSignStatus(txn.getId(),signerIdentity(user),user.getFullName());
        if (!txn.getId().equals(result.transactionId())) throw invalid("Kết quả ký không khớp giao dịch.");
        if (result.success() && result.isSigned() && "SIGNED".equals(result.status())) return applySignature(c,user,tenant,txn,result.signatureValue(),result.certSerial());
        return pendingResponse(c,txn,result.status(),result.message());
    }
    @Override @Transactional
    public SmartCaStatusResponse cancelSigning(UUID id,String email,String transactionId) {
        Contract c=getContractById(id); User user=getUserByEmail(email); requireParty(c,user);
        var txn=requireTransaction(c,user,transactionId);
        if (!txn.pending()) throw invalid("Yêu cầu này đã kết thúc, không thể hủy.");
        txn.setStatus(Status.CANCELLED); txn.setMessage("Đã hủy yêu cầu trên SmartRental. Nếu SmartCA còn thông báo, hãy chọn Từ chối."); transactions.save(txn);
        return pendingResponse(c,txn,"CANCELLED",txn.getMessage());
    }
    @Override @Transactional(readOnly=true)
    public SmartCaInitiateResponse currentSigning(UUID id,String email) {
        Contract c=contractRepository.findById(id).orElseThrow(()->new AppException(ErrorCode.CONTRACT_NOT_FOUND));
        User user=getUserByEmail(email); boolean tenant=requireParty(c,user);
        String expected=tenant?c.getTenantSignTxnId():c.getLandlordSignTxnId();
        return transactions.findByContractIdOrderByRequestedAtDesc(id).stream()
                .filter(t->t.getSignerId().equals(user.getId()) && t.getId().equals(expected))
                .filter(t->t.getStatus()==Status.SIGNED || t.pending()&&t.getExpiresAt().isAfter(Instant.now()))
                .findFirst().map(t->initiateResponse(c,user,t)).orElse(null);
    }
    @Override public List<SmartCaCertificateInfo> getCertificates(String email) { return vnptSmartCaClient.getCertificates(signerIdentity(getUserByEmail(email))); }
    @Override @Transactional
    public void refreshPendingSigning(String transactionId) {
        var id=transactions.findContractIdById(transactionId).orElse(null);
        if (id==null) return;
        Contract c=getContractById(id); // Lock the contract before loading mutable signing evidence.
        var txn=transactions.findById(transactionId).orElse(null);
        if (txn==null || !txn.pending() || txn.isSandbox()) return;
        Instant now=Instant.now();
        txn.setNextCheckAt(now.plusSeconds(15));
        if (!txn.getExpiresAt().isAfter(now) || c.getStatus()==ContractStatus.SIGNING_EXPIRED) {
            txn.setStatus(Status.EXPIRED); txn.setMessage("Yêu cầu ký đã hết hạn. Bạn có thể tạo yêu cầu mới khi hợp đồng còn hạn ký.");
        } else if (c.getStatus()!=ContractStatus.AWAITING_SIGNATURES) {
            txn.setStatus(Status.CANCELLED); txn.setMessage("Hợp đồng không còn chờ ký. Yêu cầu này đã dừng xử lý.");
        } else if (c.getClosureRequests().stream().noneMatch(r->r.getStatus()==ContractClosure.Status.PENDING||r.getStatus()==ContractClosure.Status.ACCEPTED)) {
            User signer=userRepository.findById(txn.getSignerId()).orElseThrow(()->invalid("Không tìm thấy tài khoản người ký."));
            getSigningStatus(id,signer.getEmail(),transactionId);
        }
        transactions.save(txn);
    }
    @Override public Map<String,Object> capabilities() {
        boolean sandbox=signingConfig.isSandboxMode();
        List<String> issues=new ArrayList<>();
        String host="";
        if (!sandbox) {
            if (!signingConfig.hasSpCredentials()) issues.add("MISSING_CREDENTIALS");
            if (!certificates.hasTrustedAuthorities()) issues.add("INVALID_TRUSTED_CA");
        }
        try {
            var uri=java.net.URI.create(signingConfig.getBaseUrl()); host=uri.getHost();
            if (host==null || !("https".equalsIgnoreCase(uri.getScheme()) || signingConfig.isLocalEnvironment() && Set.of("127.0.0.1","localhost","[::1]").contains(host)))
                issues.add("INVALID_ENDPOINT");
        } catch (RuntimeException ex) { issues.add("INVALID_ENDPOINT"); }
        String message=issues.contains("INVALID_TRUSTED_CA")
                ?"Dịch vụ ký số chưa hoàn tất cấu hình xác minh chứng thư. Vui lòng liên hệ quản trị viên."
                :issues.isEmpty()?"": "Dịch vụ ký số chưa sẵn sàng. Vui lòng liên hệ quản trị viên hoặc thử lại sau.";
        return Map.of("sandbox",sandbox,"environment",signingConfig.isUatGateway()?"UAT":"PRODUCTION",
                "ready",issues.isEmpty(),"issues",issues,"message",message);
    }
    @Override @Transactional(readOnly=true)
    public byte[] document(UUID id,String email) {
        Contract c=readableContract(id,email);
        var doc=documents.findById(id).orElse(null);
        if (doc==null) {
            if (RentalAgreementText.isDraft(c)) return pdf.renderDraft(c);
            if (c.getDocumentContent()==null || c.getDocumentContent().isBlank()) throw invalid("Hợp đồng chưa có văn bản đã thống nhất.");
            if (confirmedParties(c)>0 || c.getStatus()==ContractStatus.ACTIVE) {
                if (c.getDocumentHash()!=null && !c.getDocumentHash().equals(ContractDocument.hash(c.getDocumentContent())))
                    throw invalid("Nội dung hợp đồng không khớp hồ sơ đã ký.");
                return pdf.renderReceipt(c, Boolean.TRUE.equals(c.getTenantSignatureSandbox()) || Boolean.TRUE.equals(c.getLandlordSignatureSandbox()));
            }
            return pdf.render(c.getContractCode(),c.getDocumentContent(),false,signingConfig.isHostedUat());
        }
        checkStoredDocument(c, doc);
        if (doc.isSandbox() && confirmedParties(c)>0) return pdf.renderReceipt(c, true);
        return doc.getPdfData();
    }
    @Override @Transactional(readOnly=true)
    public byte[] readingCopy(UUID id, String email) {
        Contract c = readableContract(id, email);
        var doc = documents.findById(id).orElseThrow(() -> invalid("Chưa có PDF gốc đã ký."));
        if (checkStoredDocument(c, doc).count() == 0) {
            throw invalid("Chưa thể đối chiếu thông tin ký với PDF gốc.");
        }
        return pdf.renderReadingCopy(c, doc.isHostedUat());
    }
    @Override @Transactional(readOnly=true)
    public Map<String,Object> documentInfo(UUID id,String email) {
        Contract c=readableContract(id,email); var doc=documents.findById(id).orElse(null);
        if (doc == null && RentalAgreementText.isDraft(c)) {
            return Map.of("mode", "DRAFT", "signatureCount", 0, "integrityVerified", false,
                    "draftContent", RentalAgreementText.draft(c), "contentHash", "");
        }
        String mode=doc==null?(confirmedParties(c)>0 || c.getStatus()==ContractStatus.ACTIVE?"LEGACY":"UNSIGNED")
                :doc.isSandbox()?"SANDBOX":doc.isHostedUat()?"SMARTCA_UAT":"SMARTCA";
        var info = doc == null ? new ContractPdfSigner.SignatureInfo(0, false) : checkStoredDocument(c, doc);
        return Map.of("mode",mode,"signatureCount",info.count(),"integrityVerified",info.count()>0,
                "signaturesVisible",info.allVisible(),"contentHash",c.getDocumentHash()==null?"":c.getDocumentHash());
    }
    private static int confirmedParties(Contract c) {
        return (c.getTenantSignedAt() == null ? 0 : 1) + (c.getLandlordSignedAt() == null ? 0 : 1);
    }
    private ContractPdfSigner.SignatureInfo checkStoredDocument(Contract c, ContractSigningDocument doc) {
        if (c.getDocumentContent() == null || !doc.getContentHash().equals(ContractDocument.hash(c.getDocumentContent()))) {
            throw invalid("Nội dung hợp đồng không khớp PDF đã lưu.");
        }
        int confirmed = confirmedParties(c);
        if (c.getStatus() == ContractStatus.ACTIVE && (confirmed != 2 || doc.getRevision() != 2)) {
            throw invalid("Bản lưu của hợp đồng có hiệu lực chưa đủ chữ ký của hai bên. Vui lòng yêu cầu kiểm tra hồ sơ.");
        }
        if (doc.isSandbox()) return new ContractPdfSigner.SignatureInfo(0, false);
        if (doc.getRevision() != confirmed) throw invalid("Số chữ ký trong PDF không khớp hồ sơ.");
        if (confirmed == 0) return new ContractPdfSigner.SignatureInfo(0, false);
        var info = pdf.inspectSignatures(doc.getPdfData());
        if (info.count() != confirmed) throw invalid("Số chữ ký trong PDF không khớp hồ sơ.");
        return info;
    }
    private Contract readableContract(UUID id,String email) {
        Contract c=contractRepository.findById(id).orElseThrow(()->new AppException(ErrorCode.CONTRACT_NOT_FOUND)); User u=getUserByEmail(email);
        if (u.getRole()!=Role.ADMIN) requireParty(c,u); return c;
    }
    private SmartCaStatusResponse applySignature(Contract c,User user,boolean tenant,SmartCaTransaction txn,String signature,String serial) {
        requireSigningState(c);
        requireUnexpired(txn);
        if (signature==null||signature.isBlank()||serial==null||serial.isBlank()) throw invalid("Chưa nhận đủ bằng chứng chữ ký.");
        var document=documents.findById(c.getId()).orElseThrow(()->invalid("Thiếu tài liệu PDF của giao dịch."));
        if (document.isHostedUat()!=signingConfig.isHostedUat())
            throw invalid("Yêu cầu ký thuộc môi trường SmartCA khác. Vui lòng tạo lại yêu cầu.");
        if (document.getRevision()!=txn.getPdfRevision() || !txn.getSourcePdfHash().equals(ContractPdfSigner.hex(ContractPdfSigner.sha256(document.getPdfData())))
                || document.isSandbox()!=txn.isSandbox()) throw invalid("PDF đã có phiên bản mới. Vui lòng tạo lại yêu cầu ký.");
        if (!txn.isSandbox()) {
            if (!SigningCertificateValidator.normalizeSerial(serial).equals(SigningCertificateValidator.normalizeSerial(txn.getCertificateSerial()))) throw invalid("Serial chứng thư trả về không khớp yêu cầu ký.");
            var certificate=certificates.validate(txn.getCertificatePem(),txn.getChainPem(),serial,signerIdentity(user));
            byte[] completed=pdf.complete(txn.getPreparedPdf(),txn.getSignedAttributes(),signature,certificate,txn.getChainPem());
            if (pdf.verifyAll(completed)!=document.getRevision()+1) throw invalid("Không khớp số chữ ký trong tài liệu PDF.");
            requireUnexpired(txn);
            document.setPdfData(completed);
        }
        Instant now=Instant.now(); document.setRevision(document.getRevision()+1); document.setUpdatedAt(now); documents.save(document);
        txn.setSignatureValue(signature); txn.setCertificateSerial(serial); txn.setStatus(Status.SIGNED); txn.setSignedAt(now); transactions.saveAndFlush(txn);
        if (tenant) { c.setTenantSignedAt(now); c.setTenantSignature(signature); c.setTenantCertSerial(serial); }
        else { c.setLandlordSignedAt(now); c.setLandlordSignature(signature); c.setLandlordCertSerial(serial); }
        boolean both=c.getTenantSignedAt()!=null && c.getLandlordSignedAt()!=null;
        if (both) {
            if (!c.getDocumentHash().equals(c.getTenantSignHash())||!c.getDocumentHash().equals(c.getLandlordSignHash())) throw invalid("Hai bên chưa ký cùng một nội dung hợp đồng.");
            if (!txn.isSandbox()) {
                var completed=transactions.findByContractIdOrderByRequestedAtDesc(c.getId()).stream().filter(t->t.getStatus()==Status.SIGNED&&!t.isSandbox()).toList();
                if (completed.size()!=2 || completed.stream().map(SmartCaTransaction::getSignerId).distinct().count()!=2) throw invalid("Chưa có đủ bằng chứng ký của hai bên.");
                for (var evidence : completed) {
                    User signer=evidence.getSignerId().equals(c.getTenant().getId())?c.getTenant():c.getLandlord();
                    certificates.validate(evidence.getCertificatePem(),evidence.getChainPem(),evidence.getCertificateSerial(),signerIdentity(signer));
                }
            }
            c.setStatus(ContractStatus.ACTIVE); c.setActivatedAt(now);
            Room room=roomRepository.findByIdForUpdate(c.getRoom().getId()).orElseThrow(); room.setStatus(RoomStatus.RENTED); roomRepository.save(room);
            notify(c.getTenant(),c,"Hai bên đã hoàn tất bước ký hợp đồng"); notify(c.getLandlord(),c,"Hai bên đã hoàn tất bước ký hợp đồng");
        } else notify(tenant?c.getLandlord():c.getTenant(),c,"Bên còn lại đã ký. Vui lòng mở hợp đồng và hoàn tất bước ký trước hạn.");
        contractRepository.save(c); return signedResponse(c,tenant,txn);
    }
    private SmartCaTransaction requireTransaction(Contract c,User user,String id) {
        var t=transactions.findById(id==null?"":id).orElseThrow(()->invalid("Không tìm thấy giao dịch ký đã lưu. Vui lòng tạo lại yêu cầu."));
        boolean tenant=requireParty(c,user); String expected=tenant?c.getTenantSignTxnId():c.getLandlordSignTxnId();
        if (!t.getContractId().equals(c.getId())||!t.getSignerId().equals(user.getId())||!t.getId().equals(expected)
                || c.getDocumentContent()==null || !t.getContentHash().equals(ContractDocument.hash(c.getDocumentContent()))||!t.getContentHash().equals(c.getDocumentHash())) throw invalid("Giao dịch không khớp người ký hoặc nội dung hợp đồng.");
        return t;
    }
    private void requirePending(SmartCaTransaction t) {
        if (!t.pending()) throw invalid("Yêu cầu ký đã kết thúc. Vui lòng tạo yêu cầu mới.");
        requireUnexpired(t);
    }
    private void requireUnexpired(SmartCaTransaction t) {
        if (!t.getExpiresAt().isAfter(Instant.now())) throw invalid("Yêu cầu ký đã hết hạn. Vui lòng tạo yêu cầu mới.");
    }
    private SmartCaInitiateResponse initiateResponse(Contract c,User u,SmartCaTransaction t) {
        return SmartCaInitiateResponse.builder().contractId(c.getId()).transactionId(t.getId()).docId(t.getDocId())
                .dataHash(t.isSandbox()?t.getContentHash():ContractPdfSigner.hex(ContractPdfSigner.sha256(t.getSignedAttributes())))
                .signerName(u.getFullName()).signerRole(c.getTenant().getId().equals(u.getId())?"TENANT":"LANDLORD")
                .status(t.pending()?"PENDING_CONFIRMATION":t.getStatus().name()).message(t.getMessage()).sandbox(t.isSandbox()).expiresAt(t.getExpiresAt().toString()).build();
    }
    private SmartCaStatusResponse signedResponse(Contract c,boolean tenant,SmartCaTransaction t) {
        return SmartCaStatusResponse.builder().contractId(c.getId()).transactionId(t.getId()).status("SIGNED").certSerial(t.getCertificateSerial())
                .certSubject(t.getCertificateSubject()).signedAt(signedAt(c,tenant).toString()).contractCompleted(c.getStatus()==ContractStatus.ACTIVE)
                .verified(!t.isSandbox()).sandbox(t.isSandbox()).expiresAt(t.getExpiresAt().toString())
                .message(t.isSandbox()?"Đã xác nhận mô phỏng; không tạo chữ ký số thật.":"Chữ ký đã được xác minh và lưu trong PDF hợp đồng.")
                .contract(contractMapper.toContractResponse(c)).build();
    }
    private SmartCaStatusResponse pendingResponse(Contract c,SmartCaTransaction t,String status,String message) {
        return SmartCaStatusResponse.builder().contractId(c.getId()).transactionId(t.getId()).status(status).message(message)
                .sandbox(t.isSandbox()).expiresAt(t.getExpiresAt().toString()).contractCompleted(false).contract(contractMapper.toContractResponse(c)).build();
    }
    private void requireSigningState(Contract c) {
        if (c.getStatus()!=ContractStatus.AWAITING_SIGNATURES||c.getDepositPaidAt()==null||c.getDocumentContent()==null||c.getDocumentContent().isBlank()) throw invalid("Chỉ được ký hợp đồng đã cọc và đang chờ hai bên ký.");
        if (c.getClosureRequests().stream().anyMatch(r->r.getStatus()==ContractClosure.Status.PENDING||r.getStatus()==ContractClosure.Status.ACCEPTED)) throw invalid("Đang có yêu cầu hủy hoặc chấm dứt, tạm dừng ký hợp đồng.");
        if (!ContractDocument.deadline(c).isAfter(Instant.now())) throw invalid("Hợp đồng đã quá hạn ký. Vui lòng thỏa thuận xử lý tiền cọc.");
        Room room=roomRepository.findByIdForUpdate(c.getRoom().getId()).orElseThrow(()->invalid("Không tìm thấy phòng."));
        if (room.getStatus()!=RoomStatus.RESERVED) throw invalid("Phòng không còn được giữ cho hợp đồng này.");
        String hash=ContractDocument.hash(c.getDocumentContent());
        if (c.getDocumentHash()!=null&&!c.getDocumentHash().equals(hash)) throw invalid("Nội dung hợp đồng đã thay đổi. Chưa thể xác nhận chữ ký.");
        if (c.getDocumentHash()==null) c.setDocumentHash(hash);
    }
    private boolean requireParty(Contract c,User u) { if (c.getTenant().getId().equals(u.getId())) return true; if (c.getLandlord().getId().equals(u.getId())) return false; throw new AppException(ErrorCode.UNAUTHORIZED); }
    private String signerIdentity(User u) {
        if (u.getStatus()!=null && u.getStatus()!=UserStatus.ACTIVE) throw new AppException(ErrorCode.UNAUTHORIZED);
        if (u.getIdCardNumber()!=null&&!u.getIdCardNumber().isBlank() && u.isIdentityVerified()) return u.getIdCardNumber().trim();
        if (signingConfig.isSandboxMode()) return "DEMO-"+u.getId();
        throw invalid("Vui lòng hoàn tất hồ sơ định danh đã xác thực trước khi ký SmartCA.");
    }
    private Contract getContractById(UUID id) { return contractRepository.findByIdForUpdate(id).orElseThrow(()->new AppException(ErrorCode.CONTRACT_NOT_FOUND)); }
    private User getUserByEmail(String email) {
        User user=userRepository.findByEmail(email).orElseThrow(()->new AppException(ErrorCode.USER_NOT_FOUND));
        if (user.getStatus()!=UserStatus.ACTIVE) throw new AppException(ErrorCode.UNAUTHORIZED);
        return user;
    }
    private boolean activeCertificate(SmartCaCertificateInfo c) {
        if (c.getStatus()==null || !Set.of("OPERATIONAL","ACTIVE","VALID","ĐANG HOẠT ĐỘNG").contains(c.getStatus().trim().toUpperCase(Locale.ROOT))) return false;
        try { SigningCertificateValidator.parse(c.getCertificatePem()).checkValidity(); return true; } catch (Exception ex) { return false; }
    }
    private Instant signedAt(Contract c,boolean tenant) { return tenant?c.getTenantSignedAt():c.getLandlordSignedAt(); }
    private static Instant min(Instant a,Instant b) { return a.isBefore(b)?a:b; }
    private static AppException invalid(String message) { return new AppException(ErrorCode.OPERATION_NOT_ALLOWED,message); }
    private void notify(User recipient,Contract c,String text) {
        notificationService.sendNotification(SendNotificationCommand.builder().recipientId(recipient.getId()).title("Cập nhật ký hợp đồng")
                .content(text).type(NotificationType.CONTRACT).targetType("CONTRACT").targetId(c.getId().toString()).actionUrl("/contracts/"+c.getId()).priority(NotificationPriority.HIGH).build());
    }
}
