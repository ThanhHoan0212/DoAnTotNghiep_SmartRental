package com.phongtro.backend.service.impl;

import com.phongtro.backend.common.PageResponse;
import com.phongtro.backend.dto.dispute.DisputeDtos.*;
import com.phongtro.backend.entity.*;
import com.phongtro.backend.exception.AppException;
import com.phongtro.backend.exception.ErrorCode;
import com.phongtro.backend.repository.ContractDisputeAttachmentRepository;
import com.phongtro.backend.repository.ContractDisputeMessageRepository;
import com.phongtro.backend.repository.ContractDisputeRepository;
import com.phongtro.backend.repository.ContractRepository;
import com.phongtro.backend.repository.UserRepository;
import com.phongtro.backend.service.ContractDisputeService;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.PageRequest;
import org.springframework.data.domain.Pageable;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.multipart.MultipartFile;

import java.io.IOException;
import java.time.Instant;
import java.time.LocalDate;
import java.time.format.DateTimeFormatter;
import java.util.*;

@Service
@RequiredArgsConstructor
@Slf4j
public class ContractDisputeServiceImpl implements ContractDisputeService {

    private final ContractDisputeRepository disputeRepository;
    private final ContractDisputeMessageRepository messageRepository;
    private final ContractDisputeAttachmentRepository attachmentRepository;
    private final ContractRepository contractRepository;
    private final UserRepository userRepository;
    private final com.phongtro.backend.repository.SupportComplaintRepository supportComplaintRepository;
    private final com.phongtro.backend.service.ContractActivityLogService activityLogService;

    @Override
    @Transactional
    public DisputeDetailResponse createDispute(UUID contractId, CreateDisputeRequest request, String email) {
        Contract contract = getContract(contractId);
        User user = getUser(email);

        boolean isTenant = contract.getTenant().getId().equals(user.getId());
        boolean isLandlord = contract.getLandlord().getId().equals(user.getId());
        if (!isTenant && !isLandlord) {
            throw new AppException(ErrorCode.UNAUTHORIZED, "Chỉ chủ nhà hoặc người thuê của hợp đồng mới được tạo yêu cầu tranh chấp.");
        }

        User respondent = isTenant ? contract.getLandlord() : contract.getTenant();

        // Kiểm tra liên kết yêu cầu chấm dứt hợp đồng (nếu có)
        UUID closureReqId = request.closureRequestId();
        if (closureReqId != null) {
            final UUID reqId = closureReqId;
            boolean exists = contract.getClosureRequests() != null && contract.getClosureRequests().stream()
                    .anyMatch(r -> r.getRequestId().equals(reqId));
            if (!exists) {
                throw new AppException(ErrorCode.VALIDATION_FAILED, "Mã yêu cầu chấm dứt liên kết không tồn tại trong hợp đồng này.");
            }
        } else if (contract.getClosureRequests() != null) {
            // Tự động liên kết nếu đang có yêu cầu chấm dứt hợp đồng chờ xử lý
            Optional<ContractClosure> pendingClosure = contract.getClosureRequests().stream()
                    .filter(r -> r.getStatus() == ContractClosure.Status.PENDING || r.getStatus() == ContractClosure.Status.ACCEPTED)
                    .findFirst();
            if (pendingClosure.isPresent()) {
                closureReqId = pendingClosure.get().getRequestId();
            }
        }

        String disputeCode = generateDisputeCode();

        ContractDispute dispute = ContractDispute.builder()
                .disputeCode(disputeCode)
                .contract(contract)
                .closureRequestId(closureReqId)
                .creator(user)
                .respondent(respondent)
                .disputeType(request.disputeType())
                .title(request.title().trim())
                .description(request.description().trim())
                .claimAmount(request.claimAmount())
                .expectedResolution(request.expectedResolution() != null ? request.expectedResolution().trim() : null)
                .status(DisputeStatus.OPEN)
                .createdAt(Instant.now())
                .updatedAt(Instant.now())
                .build();

        ContractDispute savedDispute = disputeRepository.save(dispute);

        // Tạo thông điệp mở đầu tranh chấp
        ContractDisputeMessage initialMessage = ContractDisputeMessage.builder()
                .dispute(savedDispute)
                .sender(user)
                .senderRole(isTenant ? "TENANT" : "LANDLORD")
                .messageType(DisputeMessageType.STATEMENT)
                .content(request.description().trim())
                .proposedAmount(request.claimAmount())
                .createdAt(Instant.now())
                .build();
        messageRepository.save(initialMessage);

        // Lưu tài liệu/hình ảnh đính kèm dạng URL nếu có
        if (request.externalUrls() != null && !request.externalUrls().isEmpty()) {
            for (String url : request.externalUrls()) {
                if (url != null && !url.isBlank()) {
                    ContractDisputeAttachment att = ContractDisputeAttachment.builder()
                            .dispute(savedDispute)
                            .message(initialMessage)
                            .uploader(user)
                            .fileName("Chung_tu_dinh_kem")
                            .fileType("application/octet-stream")
                            .fileSize(0L)
                            .externalUrl(url.trim())
                            .createdAt(Instant.now())
                            .build();
                    attachmentRepository.save(att);
                }
            }
        }

        log.info("Đã tạo hồ sơ tranh chấp hợp đồng thành công: {} (Mã HĐ: {})", disputeCode, contract.getContractCode());
        return getDisputeDetail(contractId, savedDispute.getId(), email);
    }

    @Override
    @Transactional(readOnly = true)
    public DisputeDetailResponse getDisputeDetail(UUID contractId, UUID disputeId, String email) {
        ContractDispute dispute = getDispute(disputeId);
        if (!dispute.getContract().getId().equals(contractId)) {
            throw new AppException(ErrorCode.RESOURCE_NOT_FOUND, "Hồ sơ tranh chấp không thuộc hợp đồng này.");
        }
        User user = getUser(email);
        checkAccess(dispute, user);

        return toDetailResponse(dispute);
    }

    @Override
    @Transactional(readOnly = true)
    public List<DisputeSummaryResponse> getDisputesByContract(UUID contractId, String email) {
        Contract contract = getContract(contractId);
        User user = getUser(email);
        boolean isParty = contract.getTenant().getId().equals(user.getId()) || contract.getLandlord().getId().equals(user.getId());
        if (!isParty && user.getRole() != Role.ADMIN) {
            throw new AppException(ErrorCode.UNAUTHORIZED, "Bạn không có quyền xem tranh chấp của hợp đồng này.");
        }

        List<ContractDispute> disputes = disputeRepository.findByContractIdOrderByCreatedAtDesc(contractId);
        return disputes.stream().map(this::toSummaryResponse).toList();
    }

    @Override
    @Transactional(readOnly = true)
    public PageResponse<DisputeSummaryResponse> getMyDisputes(int page, int size, DisputeStatus status, String email) {
        User user = getUser(email);
        Pageable pageable = PageRequest.of(Math.max(0, page), Math.max(1, size));
        Page<ContractDispute> disputePage = disputeRepository.findMyDisputes(user.getId(), status, pageable);

        return PageResponse.<DisputeSummaryResponse>builder()
                .content(disputePage.getContent().stream().map(this::toSummaryResponse).toList())
                .pageNumber(disputePage.getNumber())
                .pageSize(disputePage.getSize())
                .totalElements(disputePage.getTotalElements())
                .totalPages(disputePage.getTotalPages())
                .isLast(disputePage.isLast())
                .build();
    }

    @Override
    @Transactional(readOnly = true)
    public PageResponse<DisputeSummaryResponse> getAllDisputesAdmin(int page, int size, DisputeStatus status, DisputeType type, String email) {
        User user = getUser(email);
        if (user.getRole() != Role.ADMIN) {
            throw new AppException(ErrorCode.UNAUTHORIZED, "Chỉ Quản trị viên mới có quyền xem toàn bộ tranh chấp.");
        }
        Pageable pageable = PageRequest.of(Math.max(0, page), Math.max(1, size));
        Page<ContractDispute> disputePage = disputeRepository.findAllAdmin(status, type, pageable);

        return PageResponse.<DisputeSummaryResponse>builder()
                .content(disputePage.getContent().stream().map(this::toSummaryResponse).toList())
                .pageNumber(disputePage.getNumber())
                .pageSize(disputePage.getSize())
                .totalElements(disputePage.getTotalElements())
                .totalPages(disputePage.getTotalPages())
                .isLast(disputePage.isLast())
                .build();
    }

    @Override
    @Transactional
    public DisputeDetailResponse postMessage(UUID contractId, UUID disputeId, RespondDisputeRequest request, String email) {
        ContractDispute dispute = getDispute(disputeId);
        if (!dispute.getContract().getId().equals(contractId)) {
            throw new AppException(ErrorCode.RESOURCE_NOT_FOUND, "Hồ sơ tranh chấp không thuộc hợp đồng này.");
        }
        User user = getUser(email);
        checkAccess(dispute, user);

        if (dispute.getStatus() == DisputeStatus.RESOLVED || dispute.getStatus() == DisputeStatus.CANCELLED) {
            if (user.getRole() != Role.ADMIN) {
                throw new AppException(ErrorCode.OPERATION_NOT_ALLOWED, "Hồ sơ tranh chấp đã hoàn tất hoặc bị hủy, không thể gửi thêm phản hồi.");
            }
        }

        boolean isCreator = dispute.getCreator().getId().equals(user.getId());
        boolean isRespondent = dispute.getRespondent().getId().equals(user.getId());
        String senderRole = user.getRole() == Role.ADMIN ? "ADMIN" : isCreator ? "CREATOR" : "RESPONDENT";

        DisputeMessageType type = request.messageType() != null ? request.messageType() : DisputeMessageType.STATEMENT;

        ContractDisputeMessage msg = ContractDisputeMessage.builder()
                .dispute(dispute)
                .sender(user)
                .senderRole(senderRole)
                .messageType(type)
                .content(request.content().trim())
                .proposedAmount(request.proposedAmount())
                .createdAt(Instant.now())
                .build();
        ContractDisputeMessage savedMsg = messageRepository.save(msg);

        // Lưu externalUrls nếu có
        if (request.externalUrls() != null && !request.externalUrls().isEmpty()) {
            for (String url : request.externalUrls()) {
                if (url != null && !url.isBlank()) {
                    ContractDisputeAttachment att = ContractDisputeAttachment.builder()
                            .dispute(dispute)
                            .message(savedMsg)
                            .uploader(user)
                            .fileName("Chung_tu_kem_phan_hoi")
                            .fileType("application/octet-stream")
                            .fileSize(0L)
                            .externalUrl(url.trim())
                            .createdAt(Instant.now())
                            .build();
                    attachmentRepository.save(att);
                }
            }
        }

        // Tự động cập nhật tiến trình trạng thái nếu đối tác gửi phản hồi đầu tiên
        if (isRespondent && dispute.getStatus() == DisputeStatus.OPEN) {
            dispute.setStatus(type == DisputeMessageType.PROPOSAL ? DisputeStatus.NEGOTIATING : DisputeStatus.RESPONDED);
        } else if (type == DisputeMessageType.PROPOSAL && dispute.getStatus() != DisputeStatus.IN_MEDIATION && dispute.getStatus() != DisputeStatus.MEDIATION_REQUESTED) {
            dispute.setStatus(DisputeStatus.NEGOTIATING);
        }

        dispute.setUpdatedAt(Instant.now());
        disputeRepository.save(dispute);

        return getDisputeDetail(contractId, disputeId, email);
    }

    @Override
    @Transactional
    public DisputeAttachmentResponse uploadAttachment(UUID contractId, UUID disputeId, UUID messageId, MultipartFile file, String email) {
        ContractDispute dispute = getDispute(disputeId);
        if (!dispute.getContract().getId().equals(contractId)) {
            throw new AppException(ErrorCode.RESOURCE_NOT_FOUND, "Hồ sơ tranh chấp không thuộc hợp đồng này.");
        }
        User user = getUser(email);
        checkAccess(dispute, user);

        if (file == null || file.isEmpty()) {
            throw new AppException(ErrorCode.VALIDATION_FAILED, "Tập tin không được để trống.");
        }
        if (file.getSize() > 25 * 1024 * 1024) {
            throw new AppException(ErrorCode.VALIDATION_FAILED, "Dung lượng tập tin vượt quá 25MB.");
        }

        ContractDisputeMessage message = null;
        if (messageId != null) {
            message = messageRepository.findById(messageId).orElse(null);
        }

        byte[] bytes;
        try {
            bytes = file.getBytes();
        } catch (IOException e) {
            log.error("Lỗi đọc dữ liệu tập tin tranh chấp:", e);
            throw new AppException(ErrorCode.UNCATEGORIZED_EXCEPTION, "Không thể đọc dữ liệu tập tin.");
        }

        ContractDisputeAttachment attachment = ContractDisputeAttachment.builder()
                .dispute(dispute)
                .message(message)
                .uploader(user)
                .fileName(file.getOriginalFilename() != null ? file.getOriginalFilename() : "dinh_kem_tranh_chap")
                .fileType(file.getContentType() != null ? file.getContentType() : "application/octet-stream")
                .fileSize(file.getSize())
                .fileData(bytes)
                .createdAt(Instant.now())
                .build();

        ContractDisputeAttachment saved = attachmentRepository.save(attachment);
        dispute.setUpdatedAt(Instant.now());
        disputeRepository.save(dispute);

        return toAttachmentResponse(saved);
    }

    @Override
    @Transactional(readOnly = true)
    public byte[] downloadAttachment(UUID contractId, UUID disputeId, UUID attachmentId, String email) {
        ContractDispute dispute = getDispute(disputeId);
        if (!dispute.getContract().getId().equals(contractId)) {
            throw new AppException(ErrorCode.RESOURCE_NOT_FOUND, "Hồ sơ tranh chấp không thuộc hợp đồng này.");
        }
        User user = getUser(email);
        checkAccess(dispute, user);

        ContractDisputeAttachment att = attachmentRepository.findById(attachmentId)
                .orElseThrow(() -> new AppException(ErrorCode.RESOURCE_NOT_FOUND, "Không tìm thấy tập tin đính kèm."));

        if (att.getFileData() == null || att.getFileData().length == 0) {
            throw new AppException(ErrorCode.RESOURCE_NOT_FOUND, "Tập tin không có dữ liệu nội dung.");
        }

        return att.getFileData();
    }

    @Override
    @Transactional(readOnly = true)
    public String getAttachmentContentType(UUID contractId, UUID disputeId, UUID attachmentId) {
        ContractDisputeAttachment att = attachmentRepository.findById(attachmentId)
                .orElseThrow(() -> new AppException(ErrorCode.RESOURCE_NOT_FOUND, "Không tìm thấy tập tin đính kèm."));
        return att.getFileType();
    }

    @Override
    @Transactional(readOnly = true)
    public String getAttachmentFileName(UUID contractId, UUID disputeId, UUID attachmentId) {
        ContractDisputeAttachment att = attachmentRepository.findById(attachmentId)
                .orElseThrow(() -> new AppException(ErrorCode.RESOURCE_NOT_FOUND, "Không tìm thấy tập tin đính kèm."));
        return att.getFileName();
    }

    @Override
    @Transactional
    public DisputeDetailResponse requestMediation(UUID contractId, UUID disputeId, String reason, String email) {
        ContractDispute dispute = getDispute(disputeId);
        if (!dispute.getContract().getId().equals(contractId)) {
            throw new AppException(ErrorCode.RESOURCE_NOT_FOUND, "Hồ sơ tranh chấp không thuộc hợp đồng này.");
        }
        User user = getUser(email);
        checkAccess(dispute, user);

        if (dispute.getStatus() == DisputeStatus.RESOLVED || dispute.getStatus() == DisputeStatus.CANCELLED) {
            throw new AppException(ErrorCode.OPERATION_NOT_ALLOWED, "Không thể yêu cầu hòa giải cho hồ sơ đã hoàn tất.");
        }

        dispute.setStatus(DisputeStatus.MEDIATION_REQUESTED);
        dispute.setUpdatedAt(Instant.now());
        disputeRepository.save(dispute);

        // Tạo message thông báo yêu cầu hòa giải
        ContractDisputeMessage msg = ContractDisputeMessage.builder()
                .dispute(dispute)
                .sender(user)
                .senderRole("SYSTEM")
                .messageType(DisputeMessageType.SYSTEM_LOG)
                .content(String.format("Người dùng %s đã gửi yêu cầu Ban quản trị SmartRental hỗ trợ hòa giải. Căn cứ/Lý do: %s",
                        user.getFullName(), (reason != null && !reason.isBlank()) ? reason.trim() : "Không đạt được thỏa thuận tự thương lượng."))
                .createdAt(Instant.now())
                .build();
        messageRepository.save(msg);

        // Chuyển tiếp yêu cầu sang khu vực Quản trị xử lý khiếu nại (support_complaints)
        try {
            SupportComplaint complaint = new SupportComplaint();
            complaint.setReporter(user);
            complaint.setContract(dispute.getContract());
            complaint.setRoom(dispute.getContract().getRoom());
            complaint.setCategory(SupportComplaint.Category.OTHER);
            complaint.setSubject("[BQT HÒA GIẢI] " + dispute.getDisputeCode() + ": " + dispute.getTitle());
            complaint.setDescription(String.format(
                    "Yêu cầu Ban Quản Trị SmartRental tiếp nhận chủ trì hòa giải tranh chấp hợp đồng %s.\n" +
                    "- Mã hồ sơ tranh chấp: %s\n" +
                    "- Loại tranh chấp: %s\n" +
                    "- Số tiền tranh chấp: %,.0f VNĐ\n" +
                    "- Người yêu cầu: %s (%s)\n" +
                    "- Căn cứ/Lý do hòa giải: %s",
                    dispute.getContract().getContractCode() != null ? dispute.getContract().getContractCode() : dispute.getContract().getId().toString(),
                    dispute.getDisputeCode() != null ? dispute.getDisputeCode() : dispute.getId().toString(),
                    dispute.getDisputeType() != null ? dispute.getDisputeType().getDisplayName() : "Tranh chấp hợp đồng",
                    dispute.getClaimAmount() != null ? dispute.getClaimAmount() : 0.0,
                    user.getFullName(),
                    user.getRole().name(),
                    (reason != null && !reason.isBlank()) ? reason.trim() : "Hai bên không đạt được thỏa thuận tự thương lượng."
            ));
            complaint.setStatus(SupportComplaint.Status.OPEN);
            supportComplaintRepository.save(complaint);
        } catch (Exception e) {
            log.warn("Không thể tạo bản ghi support_complaint tự động: {}", e.getMessage());
        }

        // Ghi nhận nhật ký kiểm toán hợp đồng (Contract Activity Log)
        try {
            activityLogService.logActivity(
                    dispute.getContract(),
                    user,
                    "DISPUTE_MEDIATION_REQUESTED",
                    "Yêu cầu BQT hỗ trợ hòa giải tranh chấp",
                    String.format("Người dùng %s đã gửi yêu cầu Ban Quản Trị hòa giải hồ sơ %s (%s). Căn cứ: %s",
                            user.getFullName(), dispute.getDisputeCode(), dispute.getTitle(),
                            (reason != null && !reason.isBlank()) ? reason.trim() : "Không đạt thỏa thuận tự thương lượng"),
                    String.format("{\"disputeId\":\"%s\",\"disputeCode\":\"%s\",\"claimAmount\":%s}",
                            dispute.getId(), dispute.getDisputeCode(), dispute.getClaimAmount())
            );
        } catch (Exception e) {
            log.warn("Không thể ghi audit log: {}", e.getMessage());
        }

        log.info("Hồ sơ tranh chấp {} được yêu cầu hòa giải bởi {} và đã chuyển đến Quản trị xử lý khiếu nại", dispute.getDisputeCode(), user.getEmail());
        return getDisputeDetail(contractId, disputeId, email);
    }

    @Override
    @Transactional
    public DisputeDetailResponse adminMediate(UUID contractId, UUID disputeId, MediateDisputeRequest request, String email) {
        ContractDispute dispute = getDispute(disputeId);
        if (!dispute.getContract().getId().equals(contractId)) {
            throw new AppException(ErrorCode.RESOURCE_NOT_FOUND, "Hồ sơ tranh chấp không thuộc hợp đồng này.");
        }
        User admin = getUser(email);
        if (admin.getRole() != Role.ADMIN) {
            throw new AppException(ErrorCode.UNAUTHORIZED, "Chỉ Quản trị viên hệ thống mới có quyền chủ trì hòa giải.");
        }

        dispute.setMediator(admin);
        dispute.setStatus(request.status());
        dispute.setUpdatedAt(Instant.now());

        if (request.status() == DisputeStatus.IN_MEDIATION) {
            // Admin tham gia đóng vai trò Hòa giải viên
            ContractDisputeMessage msg = ContractDisputeMessage.builder()
                    .dispute(dispute)
                    .sender(admin)
                    .senderRole("ADMIN")
                    .messageType(DisputeMessageType.MEDIATION_NOTE)
                    .content(request.noteOrMinutes().trim())
                    .createdAt(Instant.now())
                    .build();
            messageRepository.save(msg);

            // Đồng bộ sang danh sách xử lý khiếu nại của Admin
            updateLinkedSupportComplaint(dispute, SupportComplaint.Status.IN_PROGRESS, admin, request.noteOrMinutes());

            try {
                activityLogService.logActivity(
                        dispute.getContract(),
                        admin,
                        "DISPUTE_IN_MEDIATION",
                        "BQT tiếp nhận chủ trì hòa giải tranh chấp",
                        String.format("Quản trị viên %s đã tiếp nhận chủ trì hòa giải hồ sơ %s.",
                                admin.getFullName(), dispute.getDisputeCode()),
                        String.format("{\"disputeId\":\"%s\",\"disputeCode\":\"%s\"}", dispute.getId(), dispute.getDisputeCode())
                );
            } catch (Exception ignored) {}

        } else if (request.status() == DisputeStatus.RESOLVED) {
            // Hòa giải hoặc thỏa thuận thành công
            dispute.setResolutionType(request.resolutionType() != null ? request.resolutionType() : DisputeResolutionType.MEDIATED_SUCCESS);
            dispute.setSettlementRecord(request.noteOrMinutes().trim());
            dispute.setSettlementAgreement(request.settlementAgreement() != null ? request.settlementAgreement().trim() : null);
            dispute.setSettlementAmount(request.settlementAmount());
            dispute.setResolvedAt(Instant.now());

            ContractDisputeMessage msg = ContractDisputeMessage.builder()
                    .dispute(dispute)
                    .sender(admin)
                    .senderRole("ADMIN")
                    .messageType(DisputeMessageType.MEDIATION_MINUTES)
                    .content(String.format("BIÊN BẢN HÒA GIẢI THÀNH CÔNG:\n%s\n\nThỏa thuận thực hiện: %s%s",
                            request.noteOrMinutes().trim(),
                            request.settlementAgreement() != null ? request.settlementAgreement().trim() : "Hai bên nhất trí giải quyết.",
                            request.settlementAmount() != null ? String.format("\nSố tiền thống nhất thanh toán/bồi thường: %,.0f VNĐ", request.settlementAmount()) : ""))
                    .proposedAmount(request.settlementAmount())
                    .createdAt(Instant.now())
                    .build();
            messageRepository.save(msg);

            // Đồng bộ sang danh sách xử lý khiếu nại của Admin
            updateLinkedSupportComplaint(dispute, SupportComplaint.Status.RESOLVED, admin,
                    "Hòa giải thành công: " + request.noteOrMinutes() + (request.settlementAgreement() != null ? ". Thỏa thuận: " + request.settlementAgreement() : ""));

            try {
                activityLogService.logActivity(
                        dispute.getContract(),
                        admin,
                        "DISPUTE_RESOLVED",
                        "Hòa giải tranh chấp thành công",
                        String.format("BQT đã chủ trì hòa giải thành công hồ sơ %s. Số tiền thỏa thuận: %,.0f VNĐ.",
                                dispute.getDisputeCode(), request.settlementAmount() != null ? request.settlementAmount() : 0.0),
                        String.format("{\"disputeId\":\"%s\",\"disputeCode\":\"%s\",\"settlementAmount\":%s}",
                                dispute.getId(), dispute.getDisputeCode(), request.settlementAmount())
                );
            } catch (Exception ignored) {}

        } else if (request.status() == DisputeStatus.UNRESOLVED) {
            // Hòa giải không thành - Lập biên bản không thành chuyển Tòa án
            dispute.setResolutionType(DisputeResolutionType.ESCALATED_TO_COURT);
            dispute.setSettlementRecord(request.noteOrMinutes().trim());
            dispute.setResolvedAt(Instant.now());

            ContractDisputeMessage msg = ContractDisputeMessage.builder()
                    .dispute(dispute)
                    .sender(admin)
                    .senderRole("ADMIN")
                    .messageType(DisputeMessageType.MEDIATION_MINUTES)
                    .content(String.format("BIÊN BẢN HÒA GIẢI KHÔNG THÀNH:\n%s\n\nCăn cứ Điều 11 của Hợp đồng, Ban quản trị hướng dẫn các bên bảo toàn tài liệu chứng cứ để khởi kiện ra Tòa án nhân dân có thẩm quyền.",
                            request.noteOrMinutes().trim()))
                    .createdAt(Instant.now())
                    .build();
            messageRepository.save(msg);

            // Đồng bộ sang danh sách xử lý khiếu nại của Admin
            updateLinkedSupportComplaint(dispute, SupportComplaint.Status.REJECTED, admin,
                    "Hòa giải không thành: " + request.noteOrMinutes());

            try {
                activityLogService.logActivity(
                        dispute.getContract(),
                        admin,
                        "DISPUTE_UNRESOLVED",
                        "Hòa giải tranh chấp không thành",
                        String.format("BQT đã lập biên bản hòa giải không thành hồ sơ %s. Chuyển Tòa án giải quyết.",
                                dispute.getDisputeCode()),
                        String.format("{\"disputeId\":\"%s\",\"disputeCode\":\"%s\"}", dispute.getId(), dispute.getDisputeCode())
                );
            } catch (Exception ignored) {}
        }

        disputeRepository.save(dispute);
        log.info("Quản trị viên {} đã cập nhật kết quả hòa giải hồ sơ tranh chấp {}", admin.getEmail(), dispute.getDisputeCode());
        return getDisputeDetail(contractId, disputeId, email);
    }

    private void updateLinkedSupportComplaint(ContractDispute dispute, SupportComplaint.Status status, User admin, String response) {
        try {
            List<SupportComplaint> list = supportComplaintRepository.findAll((root, query, cb) ->
                    cb.and(
                            cb.equal(root.get("contract").get("id"), dispute.getContract().getId()),
                            cb.like(root.get("subject"), "%" + dispute.getDisputeCode() + "%")
                    )
            );
            for (SupportComplaint sc : list) {
                sc.setStatus(status);
                sc.setHandledBy(admin);
                if (response != null) sc.setResponse(response.trim());
                supportComplaintRepository.save(sc);
            }
        } catch (Exception e) {
            log.warn("Không thể đồng bộ trạng thái sang support_complaints: {}", e.getMessage());
        }
    }

    @Override
    @Transactional
    public DisputeDetailResponse cancelDispute(UUID contractId, UUID disputeId, String reason, String email) {
        ContractDispute dispute = getDispute(disputeId);
        if (!dispute.getContract().getId().equals(contractId)) {
            throw new AppException(ErrorCode.RESOURCE_NOT_FOUND, "Hồ sơ tranh chấp không thuộc hợp đồng này.");
        }
        User user = getUser(email);

        if (!dispute.getCreator().getId().equals(user.getId()) && user.getRole() != Role.ADMIN) {
            throw new AppException(ErrorCode.UNAUTHORIZED, "Chỉ người khởi tạo tranh chấp hoặc Quản trị viên mới được rút đơn.");
        }
        if (dispute.getStatus() == DisputeStatus.RESOLVED) {
            throw new AppException(ErrorCode.OPERATION_NOT_ALLOWED, "Tranh chấp đã hoàn tất giải quyết, không thể rút đơn.");
        }

        dispute.setStatus(DisputeStatus.CANCELLED);
        dispute.setResolutionType(DisputeResolutionType.WITHDRAWN);
        dispute.setUpdatedAt(Instant.now());
        dispute.setResolvedAt(Instant.now());
        disputeRepository.save(dispute);

        ContractDisputeMessage msg = ContractDisputeMessage.builder()
                .dispute(dispute)
                .sender(user)
                .senderRole("SYSTEM")
                .messageType(DisputeMessageType.SYSTEM_LOG)
                .content(String.format("Bên khởi tạo %s đã rút yêu cầu tranh chấp. Lý do: %s",
                        user.getFullName(), (reason != null && !reason.isBlank()) ? reason.trim() : "Hai bên đã tự thỏa thuận hoặc không tiếp tục khiếu nại."))
                .createdAt(Instant.now())
                .build();
        messageRepository.save(msg);

        log.info("Hồ sơ tranh chấp {} đã được rút bởi {}", dispute.getDisputeCode(), user.getEmail());
        return getDisputeDetail(contractId, disputeId, email);
    }

    // Helper methods
    private Contract getContract(UUID id) {
        return contractRepository.findById(id)
                .orElseThrow(() -> new AppException(ErrorCode.RESOURCE_NOT_FOUND, "Không tìm thấy hợp đồng."));
    }

    private User getUser(String email) {
        return userRepository.findByEmail(email)
                .orElseThrow(() -> new AppException(ErrorCode.USER_NOT_FOUND));
    }

    private ContractDispute getDispute(UUID id) {
        return disputeRepository.findById(id)
                .orElseThrow(() -> new AppException(ErrorCode.RESOURCE_NOT_FOUND, "Không tìm thấy hồ sơ tranh chấp."));
    }

    private void checkAccess(ContractDispute dispute, User user) {
        if (user.getRole() == Role.ADMIN) return;
        boolean isCreator = dispute.getCreator().getId().equals(user.getId());
        boolean isRespondent = dispute.getRespondent().getId().equals(user.getId());
        if (!isCreator && !isRespondent) {
            throw new AppException(ErrorCode.UNAUTHORIZED, "Bạn không có quyền truy cập hồ sơ tranh chấp này.");
        }
    }

    private String generateDisputeCode() {
        String datePrefix = LocalDate.now().format(DateTimeFormatter.ofPattern("yyyyMM"));
        String randomSuffix = UUID.randomUUID().toString().replace("-", "").substring(0, 6).toUpperCase();
        return "TC-" + datePrefix + "-" + randomSuffix;
    }

    private DisputeSummaryResponse toSummaryResponse(ContractDispute d) {
        boolean creatorIsTenant = d.getCreator().getId().equals(d.getContract().getTenant().getId());
        return DisputeSummaryResponse.builder()
                .id(d.getId())
                .disputeCode(d.getDisputeCode())
                .contractId(d.getContract().getId())
                .contractCode(d.getContract().getContractCode())
                .roomTitle(d.getContract().getRoom() != null ? d.getContract().getRoom().getTitle() : "Phòng trọ")
                .closureRequestId(d.getClosureRequestId())
                .creatorId(d.getCreator().getId())
                .creatorName(d.getCreator().getFullName())
                .creatorRole(creatorIsTenant ? "Người thuê" : "Chủ nhà")
                .respondentId(d.getRespondent().getId())
                .respondentName(d.getRespondent().getFullName())
                .respondentRole(creatorIsTenant ? "Chủ nhà" : "Người thuê")
                .disputeType(d.getDisputeType())
                .title(d.getTitle())
                .claimAmount(d.getClaimAmount())
                .status(d.getStatus())
                .resolutionType(d.getResolutionType())
                .settlementAmount(d.getSettlementAmount())
                .createdAt(d.getCreatedAt())
                .updatedAt(d.getUpdatedAt())
                .resolvedAt(d.getResolvedAt())
                .build();
    }

    private DisputeDetailResponse toDetailResponse(ContractDispute d) {
        boolean creatorIsTenant = d.getCreator().getId().equals(d.getContract().getTenant().getId());

        String closureKind = null;
        String closureStatus = null;
        String closureReason = null;
        if (d.getClosureRequestId() != null && d.getContract().getClosureRequests() != null) {
            for (ContractClosure cc : d.getContract().getClosureRequests()) {
                if (d.getClosureRequestId().equals(cc.getRequestId())) {
                    closureKind = cc.getKind() != null ? cc.getKind().name() : null;
                    closureStatus = cc.getStatus() != null ? cc.getStatus().name() : null;
                    closureReason = cc.getReason();
                    break;
                }
            }
        }

        List<DisputeAttachmentResponse> allAttachments = d.getAttachments() != null ? d.getAttachments().stream()
                .map(this::toAttachmentResponse)
                .toList() : List.of();

        List<DisputeMessageResponse> messageResponses = d.getMessages() != null ? d.getMessages().stream()
                .map(m -> DisputeMessageResponse.builder()
                        .id(m.getId())
                        .senderId(m.getSender().getId())
                        .senderName(m.getSender().getFullName())
                        .senderEmail(m.getSender().getEmail())
                        .senderRole(m.getSenderRole())
                        .messageType(m.getMessageType())
                        .content(m.getContent())
                        .proposedAmount(m.getProposedAmount())
                        .createdAt(m.getCreatedAt())
                        .attachments(allAttachments.stream()
                                .filter(a -> m.getId().equals(a.messageId()))
                                .toList())
                        .build())
                .toList() : List.of();

        return DisputeDetailResponse.builder()
                .id(d.getId())
                .disputeCode(d.getDisputeCode())
                .contractId(d.getContract().getId())
                .contractCode(d.getContract().getContractCode())
                .roomTitle(d.getContract().getRoom() != null ? d.getContract().getRoom().getTitle() : "Phòng trọ")
                .closureRequestId(d.getClosureRequestId())
                .closureRequestKind(closureKind)
                .closureRequestStatus(closureStatus)
                .closureRequestReason(closureReason)
                .creatorId(d.getCreator().getId())
                .creatorName(d.getCreator().getFullName())
                .creatorRole(creatorIsTenant ? "Người thuê" : "Chủ nhà")
                .respondentId(d.getRespondent().getId())
                .respondentName(d.getRespondent().getFullName())
                .respondentRole(creatorIsTenant ? "Chủ nhà" : "Người thuê")
                .disputeType(d.getDisputeType())
                .title(d.getTitle())
                .description(d.getDescription())
                .claimAmount(d.getClaimAmount())
                .expectedResolution(d.getExpectedResolution())
                .status(d.getStatus())
                .settlementRecord(d.getSettlementRecord())
                .settlementAgreement(d.getSettlementAgreement())
                .settlementAmount(d.getSettlementAmount())
                .resolutionType(d.getResolutionType())
                .mediatorId(d.getMediator() != null ? d.getMediator().getId() : null)
                .mediatorName(d.getMediator() != null ? d.getMediator().getFullName() : null)
                .messages(messageResponses)
                .attachments(allAttachments)
                .createdAt(d.getCreatedAt())
                .updatedAt(d.getUpdatedAt())
                .resolvedAt(d.getResolvedAt())
                .build();
    }

    private DisputeAttachmentResponse toAttachmentResponse(ContractDisputeAttachment a) {
        String downloadUrl = a.getFileData() != null && a.getFileData().length > 0
                ? String.format("/api/v1/contracts/%s/disputes/%s/attachments/%s",
                a.getDispute().getContract().getId(), a.getDispute().getId(), a.getId())
                : null;

        return DisputeAttachmentResponse.builder()
                .id(a.getId())
                .messageId(a.getMessage() != null ? a.getMessage().getId() : null)
                .uploaderId(a.getUploader().getId())
                .uploaderName(a.getUploader().getFullName())
                .fileName(a.getFileName())
                .fileType(a.getFileType())
                .fileSize(a.getFileSize())
                .downloadUrl(downloadUrl)
                .externalUrl(a.getExternalUrl())
                .createdAt(a.getCreatedAt())
                .build();
    }
}
