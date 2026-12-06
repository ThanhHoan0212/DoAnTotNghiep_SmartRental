package com.phongtro.backend.service.impl;

import com.phongtro.backend.dto.smartca.*;
import com.phongtro.backend.entity.*;
import com.phongtro.backend.exception.AppException;
import com.phongtro.backend.exception.ErrorCode;
import com.phongtro.backend.mapper.ContractMapper;
import com.phongtro.backend.repository.ContractRepository;
import com.phongtro.backend.repository.RoomRepository;
import com.phongtro.backend.repository.UserRepository;
import com.phongtro.backend.service.SmartCaService;
import com.phongtro.backend.service.client.VnptSmartCaClient;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import com.phongtro.backend.dto.notification.NotificationDtos.SendNotificationCommand;
import com.phongtro.backend.entity.NotificationPriority;
import com.phongtro.backend.entity.NotificationType;
import com.phongtro.backend.service.NotificationService;
import java.time.Instant;
import java.util.List;
import java.util.UUID;

@Slf4j
@Service
@RequiredArgsConstructor
public class SmartCaServiceImpl implements SmartCaService {

    private final ContractRepository contractRepository;
    private final RoomRepository roomRepository;
    private final UserRepository userRepository;
    private final VnptSmartCaClient vnptSmartCaClient;
    private final ContractMapper contractMapper;
    private final NotificationService notificationService;

    private final com.phongtro.backend.config.VnptSmartCaProperties signingConfig;

    @Override
    @Transactional
    public SmartCaInitiateResponse initiateSigning(UUID id, String email, SmartCaInitiateRequest request) {
        Contract contract = getContractById(id);
        User user = getUserByEmail(email);
        boolean tenant = requireParty(contract, user);
        requireSigningState(contract);
        if (signedAt(contract, tenant) != null) throw invalid("Bạn đã ký hợp đồng này.");
        String identity = signerIdentity(user);
        if (request != null && request.getIdCardNumber() != null && !request.getIdCardNumber().isBlank()
                && !identity.equals(request.getIdCardNumber().trim())) {
            throw invalid("Thông tin người ký phải khớp hồ sơ đã xác thực của tài khoản.");
        }
        String hash = contract.getDocumentHash();
        if ((contract.getTenantSignedAt() != null && contract.getTenantSignHash() == null)
                || (contract.getLandlordSignedAt() != null && contract.getLandlordSignHash() == null)) {
            throw invalid("Hợp đồng cũ thiếu thông tin đối chiếu chữ ký. Vui lòng liên hệ hỗ trợ để xử lý trước khi ký tiếp.");
        }
        String txn = "SP_CA_" + UUID.randomUUID();
        var result = vnptSmartCaClient.initiateSign(identity, user.getFullName(), txn, contract.getContractCode(), hash,
                request != null ? request.getSerialNumber() : "");
        if (!result.success() || !txn.equals(result.transactionId()) || (!signingConfig.isSandboxMode() && result.isSandbox())) {
            throw invalid("Chưa khởi tạo được giao dịch ký. Vui lòng thử lại sau.");
        }
        if (tenant) {
            contract.setTenantSignTxnId(txn); contract.setTenantSignHash(hash); contract.setTenantSignatureSandbox(result.isSandbox());
        } else {
            contract.setLandlordSignTxnId(txn); contract.setLandlordSignHash(hash); contract.setLandlordSignatureSandbox(result.isSandbox());
        }
        contractRepository.save(contract);
        return SmartCaInitiateResponse.builder().contractId(id).transactionId(txn).docId(contract.getContractCode())
                .dataHash(hash).signerCccd(identity).signerName(user.getFullName()).signerRole(tenant ? "TENANT" : "LANDLORD")
                .status(result.status()).message(result.message()).sandbox(result.isSandbox()).build();
    }

    @Override
    @Transactional
    public SmartCaStatusResponse confirmSigning(UUID id, String email, SmartCaConfirmRequest request) {
        Contract contract = getContractById(id);
        User user = getUserByEmail(email);
        boolean tenant = requireParty(contract, user);
        requireTransaction(contract, tenant, request.getTransactionId());
        if (signedAt(contract, tenant) != null) return signedResponse(contract, tenant);
        requireSigningState(contract);
        boolean sandbox = Boolean.TRUE.equals(tenant ? contract.getTenantSignatureSandbox() : contract.getLandlordSignatureSandbox());
        if (sandbox && !signingConfig.isSandboxMode() || request.isSandboxConfirm() && !sandbox) {
            throw invalid("Giao dịch này không cho phép ký giả lập. Vui lòng tạo lại bước ký.");
        }
        var result = vnptSmartCaClient.confirmSign(signerIdentity(user), user.getFullName(), request.getTransactionId(),
                request.getPin(), "", sandbox);
        if (!request.getTransactionId().equals(result.transactionId())) throw invalid("Kết quả ký không khớp giao dịch.");
        if (result.success() && "SIGNED".equalsIgnoreCase(result.status())) {
            return applySignature(contract, user, tenant, result.signatureValue(), result.certSerial());
        }
        return pendingResponse(contract, request.getTransactionId(), result.status(), result.message());
    }

    @Override
    @Transactional
    public SmartCaStatusResponse getSigningStatus(UUID id, String email, String transactionId) {
        Contract contract = getContractById(id);
        User user = getUserByEmail(email);
        boolean tenant = requireParty(contract, user);
        requireTransaction(contract, tenant, transactionId);
        if (signedAt(contract, tenant) != null) return signedResponse(contract, tenant);
        requireSigningState(contract);
        if (Boolean.TRUE.equals(tenant ? contract.getTenantSignatureSandbox() : contract.getLandlordSignatureSandbox())
                && !signingConfig.isSandboxMode()) throw invalid("Chế độ ký thử nghiệm đã tắt. Vui lòng tạo lại bước ký.");
        var result = vnptSmartCaClient.checkSignStatus(transactionId, signerIdentity(user), user.getFullName());
        if (!transactionId.equals(result.transactionId())) throw invalid("Kết quả ký không khớp giao dịch.");
        if (result.success() && result.isSigned() && "SIGNED".equalsIgnoreCase(result.status())) {
            return applySignature(contract, user, tenant, result.signatureValue(), result.certSerial());
        }
        return pendingResponse(contract, transactionId, result.status(), result.message());
    }

    @Override
    public List<SmartCaCertificateInfo> getCertificates(String email) {
        return vnptSmartCaClient.getCertificates(signerIdentity(getUserByEmail(email)));
    }

    private void requireSigningState(Contract contract) {
        if (contract.getStatus() != ContractStatus.AWAITING_SIGNATURES || contract.getDepositPaidAt() == null
                || contract.getDocumentContent() == null || contract.getDocumentContent().isBlank()) {
            throw invalid("Chỉ được ký hợp đồng đã cọc và đang chờ hai bên ký.");
        }
        if (hasOpenClosure(contract)) throw invalid("Đang có yêu cầu hủy chờ xác nhận, tạm dừng ký hợp đồng.");
        if (!com.phongtro.backend.service.ContractDocument.deadline(contract).isAfter(Instant.now())) {
            throw invalid("Hợp đồng đã quá hạn ký. Vui lòng thỏa thuận xử lý tiền cọc.");
        }
        Room room = roomRepository.findByIdForUpdate(contract.getRoom().getId()).orElseThrow(() -> invalid("Không tìm thấy phòng."));
        if (room.getStatus() != RoomStatus.RESERVED) throw invalid("Phòng không còn được giữ cho hợp đồng này.");
        String hash = com.phongtro.backend.service.ContractDocument.hash(contract.getDocumentContent());
        if (contract.getDocumentHash() != null && !hash.equals(contract.getDocumentHash())) {
            throw invalid("Nội dung hợp đồng đã thay đổi. Chưa thể xác nhận chữ ký.");
        }
        if (contract.getDocumentHash() == null) contract.setDocumentHash(hash);
    }

    private void requireTransaction(Contract contract, boolean tenant, String txn) {
        String expected = tenant ? contract.getTenantSignTxnId() : contract.getLandlordSignTxnId();
        String hash = tenant ? contract.getTenantSignHash() : contract.getLandlordSignHash();
        if (txn == null || !txn.equals(expected) || hash == null || contract.getDocumentContent() == null
                || !hash.equals(com.phongtro.backend.service.ContractDocument.hash(contract.getDocumentContent()))
                || !hash.equals(contract.getDocumentHash())) {
            throw invalid("Giao dịch ký không khớp người ký hoặc nội dung hợp đồng. Vui lòng mở lại bước ký.");
        }
    }

    private SmartCaStatusResponse applySignature(Contract contract, User user, boolean tenant, String signature, String serial) {
        requireSigningState(contract);
        if (signature == null || signature.isBlank() || serial == null || serial.isBlank()) throw invalid("Chưa nhận được đầy đủ bằng chứng chữ ký.");
        Instant now = Instant.now();
        if (tenant) { contract.setTenantSignedAt(now); contract.setTenantSignature(signature); contract.setTenantCertSerial(serial); }
        else { contract.setLandlordSignedAt(now); contract.setLandlordSignature(signature); contract.setLandlordCertSerial(serial); }
        // The agreed document is immutable. Signature evidence is stored separately.
        boolean both = contract.getTenantSignedAt() != null && contract.getLandlordSignedAt() != null;
        if (both) {
            if (!contract.getDocumentHash().equals(contract.getTenantSignHash()) || !contract.getDocumentHash().equals(contract.getLandlordSignHash())) {
                throw invalid("Hai chữ ký chưa cùng xác nhận một nội dung hợp đồng.");
            }
            contract.setStatus(ContractStatus.ACTIVE); contract.setActivatedAt(now);
            Room room = roomRepository.findByIdForUpdate(contract.getRoom().getId()).orElseThrow();
            room.setStatus(RoomStatus.RENTED); roomRepository.save(room);
            String text = "Hai bên đã hoàn tất ký hợp đồng " + contract.getContractCode() + ".";
            sendSmartCaNotification(contract.getTenant().getId(), null, "Hai bên đã hoàn tất ký hợp đồng", text, contract.getId().toString(), NotificationPriority.HIGH);
            sendSmartCaNotification(contract.getLandlord().getId(), null, "Hai bên đã hoàn tất ký hợp đồng", text, contract.getId().toString(), NotificationPriority.HIGH);
        } else {
            User other = tenant ? contract.getLandlord() : contract.getTenant();
            sendSmartCaNotification(other.getId(), user.getId(), "Bên còn lại đã ký hợp đồng", "Vui lòng đọc và ký hợp đồng trước hạn ký.", contract.getId().toString(), NotificationPriority.HIGH);
        }
        contractRepository.save(contract);
        return signedResponse(contract, tenant);
    }

    private SmartCaStatusResponse signedResponse(Contract c, boolean tenant) {
        boolean sandbox = Boolean.TRUE.equals(tenant ? c.getTenantSignatureSandbox() : c.getLandlordSignatureSandbox());
        return SmartCaStatusResponse.builder().contractId(c.getId()).transactionId(tenant ? c.getTenantSignTxnId() : c.getLandlordSignTxnId())
                .status("SIGNED").signatureValue(tenant ? c.getTenantSignature() : c.getLandlordSignature())
                .certSerial(tenant ? c.getTenantCertSerial() : c.getLandlordCertSerial()).signedAt(signedAt(c, tenant).toString())
                .contractCompleted(c.getStatus() == ContractStatus.ACTIVE)
                .message(sandbox ? "Đã xác nhận ký thử nghiệm; đây không phải chữ ký số thật." : "Đã nhận kết quả ký từ VNPT SmartCA.")
                .contract(contractMapper.toContractResponse(c)).build();
    }
    private SmartCaStatusResponse pendingResponse(Contract c, String txn, String status, String message) {
        return SmartCaStatusResponse.builder().contractId(c.getId()).transactionId(txn).status(status).message(message)
                .contractCompleted(false).contract(contractMapper.toContractResponse(c)).build();
    }
    private Instant signedAt(Contract c, boolean tenant) { return tenant ? c.getTenantSignedAt() : c.getLandlordSignedAt(); }
    private boolean requireParty(Contract c, User user) {
        if (c.getTenant().getId().equals(user.getId())) return true;
        if (c.getLandlord().getId().equals(user.getId())) return false;
        throw new AppException(ErrorCode.UNAUTHORIZED, "Chỉ hai bên trong hợp đồng được thực hiện bước ký.");
    }
    private String signerIdentity(User user) {
        if (user.getIdCardNumber() != null && !user.getIdCardNumber().isBlank()) return user.getIdCardNumber().trim();
        if (signingConfig.isSandboxMode()) return "DEMO-" + user.getId();
        throw invalid("Vui lòng hoàn tất hồ sơ định danh trước khi ký SmartCA.");
    }
    private AppException invalid(String text) { return new AppException(ErrorCode.OPERATION_NOT_ALLOWED, text); }
    private Contract getContractById(UUID id) {
        return contractRepository.findByIdForUpdate(id).orElseThrow(() -> new AppException(ErrorCode.CONTRACT_NOT_FOUND));
    }
    private User getUserByEmail(String email) {
        return userRepository.findByEmail(email).orElseThrow(() -> new AppException(ErrorCode.USER_NOT_FOUND));
    }
    private boolean hasOpenClosure(Contract c) {
        return c.getClosureRequests().stream().anyMatch(r -> r.getStatus() == ContractClosure.Status.PENDING || r.getStatus() == ContractClosure.Status.ACCEPTED);
    }

    private void sendSmartCaNotification(UUID recipientId, UUID senderId, String title, String content, String contractId, NotificationPriority priority) {
        try {
            notificationService.sendNotification(
                    SendNotificationCommand.builder()
                            .recipientId(recipientId)
                            .senderId(senderId)
                            .title(title)
                            .content(content)
                            .type(NotificationType.CONTRACT)
                            .targetType("CONTRACT")
                            .targetId(contractId)
                            .actionUrl("/contracts")
                            .priority(priority != null ? priority : NotificationPriority.NORMAL)
                            .build()
            );
        } catch (Exception ex) {
            log.warn("Failed to dispatch SmartCA notification: {}", ex.getMessage());
        }
    }
}
