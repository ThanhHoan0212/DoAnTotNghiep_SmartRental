package com.phongtro.backend.service.impl;

import com.phongtro.backend.common.PageResponse;
import com.phongtro.backend.dto.request.CreateContractRequest;
import com.phongtro.backend.dto.request.CreateClosureRequest;
import com.phongtro.backend.dto.request.RespondClosureRequest;
import com.phongtro.backend.dto.request.UpdateContractStatusRequest;
import com.phongtro.backend.dto.response.ContractResponse;
import com.phongtro.backend.entity.*;
import com.phongtro.backend.exception.AppException;
import com.phongtro.backend.exception.ErrorCode;
import com.phongtro.backend.mapper.ContractMapper;
import com.phongtro.backend.repository.ContractRepository;
import com.phongtro.backend.repository.RoomRepository;
import com.phongtro.backend.repository.UserRepository;
import com.phongtro.backend.dto.notification.NotificationDtos.SendNotificationCommand;
import com.phongtro.backend.entity.NotificationPriority;
import com.phongtro.backend.entity.NotificationType;
import com.phongtro.backend.service.ContractService;
import com.phongtro.backend.service.NotificationService;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.PageRequest;
import org.springframework.data.domain.Pageable;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.LocalDate;
import java.time.Instant;
import java.time.temporal.ChronoUnit;
import java.time.format.DateTimeFormatter;
import java.util.List;
import java.util.UUID;

@Slf4j
@Service
@RequiredArgsConstructor
public class ContractServiceImpl implements ContractService {

    private final ContractRepository contractRepository;
    private final RoomRepository roomRepository;
    private final UserRepository userRepository;
    private final ContractMapper contractMapper;
    private final NotificationService notificationService;
    private final com.phongtro.backend.service.ContractActivityLogService activityLogService;

    @Override
    @Transactional
    public ContractResponse createContractRequest(CreateContractRequest request, String tenantEmail) {
        User tenant = getUserByEmail(tenantEmail);

        // Bắt buộc người thuê phải hoàn tất định danh eKYC trước khi gửi yêu cầu thuê / cọc phòng (trừ ADMIN)
        if (!tenant.isIdentityVerified() && tenant.getRole() != Role.ADMIN) {
            throw new AppException(ErrorCode.EKYC_REQUIRED, "Bạn cần hoàn tất xác thực danh tính điện tử eKYC (độ tin cậy > 85%) trước khi gửi yêu cầu thuê phòng & đặt cọc.");
        }

        Room room = roomRepository.findByIdForUpdate(request.getRoomId())
                .orElseThrow(() -> new AppException(ErrorCode.RESOURCE_NOT_FOUND, "Không tìm thấy phòng trọ"));

        // 1. Kiểm tra trạng thái phòng: chỉ phòng APPROVED mới được phép thuê
        if (room.getStatus() == RoomStatus.RENTED) {
            throw new AppException(ErrorCode.OPERATION_NOT_ALLOWED, "Phòng trọ này hiện đã có người thuê");
        }
        if (room.getStatus() != RoomStatus.APPROVED) {
            throw new AppException(ErrorCode.OPERATION_NOT_ALLOWED, "Phòng trọ hiện chưa sẵn sàng để đặt thuê");
        }

        // 2. Không cho phép chủ nhà tự gửi yêu cầu thuê phòng của chính mình
        if (room.getLandlord().getId().equals(tenant.getId())) {
            throw new AppException(ErrorCode.OPERATION_NOT_ALLOWED, "Bạn không thể gửi yêu cầu thuê phòng do chính mình đăng tin");
        }

        // 3. Kiểm tra ngày bắt đầu và kết thúc
        if (request.getEndDate().isBefore(request.getStartDate()) || request.getEndDate().isEqual(request.getStartDate())) {
            throw new AppException(ErrorCode.OPERATION_NOT_ALLOWED, "Ngày kết thúc hợp đồng phải sau ngày bắt đầu thuê");
        }

        // The room write lock serializes simultaneous requests. Only committed requests count.
        contractRepository.blockingRentalRequest(tenant.getEmail(), room.getId(), Instant.now()).ifPresent(previous -> {
            if (previous.getRetryAt() == null) {
                throw new AppException(ErrorCode.RENTAL_REQUEST_OPEN,
                        "Bạn đã có yêu cầu hoặc hợp đồng cho phòng này. Vui lòng xem trong mục Hợp đồng.");
            }
            String retry = DateTimeFormatter.ofPattern("HH:mm:ss 'ngày' dd/MM/yyyy")
                    .withZone(java.time.ZoneId.of("Asia/Ho_Chi_Minh")).format(previous.getRetryAt());
            throw new AppException(ErrorCode.RENTAL_REQUEST_LIMIT,
                    "Mỗi tài khoản chỉ được gửi một yêu cầu cho cùng phòng trong 24 giờ. Bạn có thể gửi lại từ " + retry + ".");
        });

        // 5. Kiểm tra phòng đã có hợp đồng ACTIVE nào khác chưa
        boolean isRented = contractRepository.existsByRoomAndStatus(room, ContractStatus.ACTIVE);
        if (isRented) {
            throw new AppException(ErrorCode.OPERATION_NOT_ALLOWED, "Phòng trọ này đã được ký hợp đồng cho người khác");
        }

        // 6. Sinh mã hợp đồng tự động (VD: HD-202609-A1B2C3)
        String datePrefix = today().format(DateTimeFormatter.ofPattern("yyyyMM"));
        String randomSuffix = UUID.randomUUID().toString().substring(0, 6).toUpperCase();
        String contractCode = "YC-" + datePrefix + "-" + randomSuffix;

        // 7. Số tiền cọc: nếu không nhập thì mặc định bằng 1 tháng tiền phòng
        Double deposit = request.getDepositAmount() != null
                ? request.getDepositAmount()
                : room.getPrice();
        if (deposit == null || !Double.isFinite(deposit) || deposit < 5000 || deposit > 9999999999L || deposit != Math.rint(deposit)) {
            throw new AppException(ErrorCode.OPERATION_NOT_ALLOWED, "Tiền cọc phải là số nguyên từ 5.000 đến 9.999.999.999 đồng để thanh toán qua VNPAY.");
        }

        Contract contract = Contract.builder()
                .contractCode(contractCode)
                .requestCode(contractCode)
                .tenant(tenant)
                .landlord(room.getLandlord())
                .room(room)
                .startDate(request.getStartDate())
                .endDate(request.getEndDate())
                .monthlyRent(room.getPrice())
                .depositAmount(deposit)
                .status(ContractStatus.PENDING)
                .terms(request.getTerms())
                .build();

        Contract saved = contractRepository.save(contract);
        log.info("Tenant [{}] created rental contract request [{}] for room [{}]", tenantEmail, contractCode, room.getId());

        activityLogService.logActivity(
                saved,
                tenant,
                "CONTRACT_CREATED",
                "Gửi yêu cầu thuê phòng",
                "Khách thuê " + tenant.getFullName() + " đã gửi yêu cầu thuê phòng \"" + room.getTitle() + "\" (Mã HĐ: " + contractCode + ").",
                null
        );

        sendContractNotification(
                room.getLandlord().getId(),
                tenant.getId(),
                "Yêu cầu thuê phòng mới",
                "Khách thuê " + tenant.getFullName() + " đã gửi yêu cầu thuê phòng \"" + room.getTitle() + "\" (Mã: " + contractCode + ").",
                saved.getId() != null ? saved.getId().toString() : null,
                NotificationPriority.HIGH
        );

        return contractMapper.toContractResponse(saved);
    }

    @Override
    @Transactional(readOnly = true)
    public ContractResponse getContractById(UUID contractId, String userEmail) {
        Contract contract = getContractEntityById(contractId);
        User user = getUserByEmail(userEmail);

        boolean isTenant = contract.getTenant().getId().equals(user.getId());
        boolean isLandlord = contract.getLandlord().getId().equals(user.getId());
        boolean isAdmin = user.getRole() == Role.ADMIN;

        if (!isTenant && !isLandlord && !isAdmin) {
            throw new AppException(ErrorCode.UNAUTHORIZED, "Bạn không có quyền xem thông tin hợp đồng này");
        }

        return contractMapper.toContractResponse(contract);
    }

    @Override
    @Transactional(readOnly = true)
    public PageResponse<ContractResponse> getTenantContracts(String tenantEmail, ContractStatus status, int page, int size) {
        User tenant = getUserByEmail(tenantEmail);
        Pageable pageable = PageRequest.of(Math.max(0, page), size > 0 ? size : 10);

        Page<Contract> contracts = (status != null)
                ? contractRepository.findByTenantAndStatusOrderByCreatedAtDesc(tenant, status, pageable)
                : contractRepository.findByTenantOrderByCreatedAtDesc(tenant, pageable);

        return PageResponse.from(contracts.map(contractMapper::toContractResponse));
    }

    @Override
    @Transactional(readOnly = true)
    public PageResponse<ContractResponse> getLandlordContracts(String landlordEmail, ContractStatus status, UUID roomId, int page, int size) {
        User landlord = getUserByEmail(landlordEmail);
        Pageable pageable = PageRequest.of(Math.max(0, page), size > 0 ? size : 10);

        Page<Contract> contracts;
        if (roomId != null && status != null) {
            contracts = contractRepository.findByLandlordAndRoomIdAndStatusOrderByCreatedAtDesc(landlord, roomId, status, pageable);
        } else if (roomId != null) {
            contracts = contractRepository.findByLandlordAndRoomIdOrderByCreatedAtDesc(landlord, roomId, pageable);
        } else if (status != null) {
            contracts = contractRepository.findByLandlordAndStatusOrderByCreatedAtDesc(landlord, status, pageable);
        } else {
            contracts = contractRepository.findByLandlordOrderByCreatedAtDesc(landlord, pageable);
        }

        return PageResponse.from(contracts.map(contractMapper::toContractResponse));
    }

    @Override
    @Transactional(readOnly = true)
    public PageResponse<ContractResponse> getAllContractsForAdmin(ContractStatus status, int page, int size) {
        Pageable pageable = PageRequest.of(Math.max(0, page), size > 0 ? size : 10);

        Page<Contract> contracts = (status != null)
                ? contractRepository.findByStatusOrderByCreatedAtDesc(status, pageable)
                : contractRepository.findAllByOrderByCreatedAtDesc(pageable);

        return PageResponse.from(contracts.map(contractMapper::toContractResponse));
    }

    @Override
    @Transactional
    public ContractResponse updateContractStatus(UUID contractId, UpdateContractStatusRequest request, String userEmail) {
        Contract contract = getContractEntityById(contractId);
        User user = getUserByEmail(userEmail);

        boolean isTenant = contract.getTenant().getId().equals(user.getId());
        boolean isLandlord = contract.getLandlord().getId().equals(user.getId());
        boolean isAdmin = user.getRole() == Role.ADMIN;

        ContractStatus currentStatus = contract.getStatus();
        ContractStatus targetStatus = request.getStatus();

        if ((targetStatus == ContractStatus.REJECTED || targetStatus == ContractStatus.CANCELLED
                || targetStatus == ContractStatus.TERMINATED)
                && (request.getReason() == null || request.getReason().isBlank())) {
            throw new AppException(ErrorCode.OPERATION_NOT_ALLOWED, "Vui lòng nhập lý do xử lý hợp đồng");
        }

        switch (targetStatus) {
            case AWAITING_DEPOSIT:
                // Chỉ Chủ nhà hoặc Admin mới có quyền duyệt hợp đồng
                if (!isLandlord && !isAdmin) {
                    throw new AppException(ErrorCode.UNAUTHORIZED, "Chỉ chủ nhà hoặc quản trị viên mới có quyền phê duyệt hợp đồng");
                }
                if (currentStatus != ContractStatus.PENDING) {
                    throw new AppException(ErrorCode.OPERATION_NOT_ALLOWED, "Chỉ có thể phê duyệt hợp đồng đang ở trạng thái chờ duyệt (PENDING)");
                }

                if (contract.getStartDate().isBefore(today())) {
                    throw new AppException(ErrorCode.OPERATION_NOT_ALLOWED, "Ngày bắt đầu thuê đã qua. Vui lòng gửi yêu cầu mới với thời hạn phù hợp");
                }

                // 1. KHÓA BI QUAN (PESSIMISTIC WRITE LOCK) bản ghi Room:
                // Ngăn chặn race condition khi có 2 hoặc nhiều người/luồng cùng duyệt/ký hợp đồng cho phòng này cùng lúc
                Room lockedRoom = roomRepository.findByIdForUpdate(contract.getRoom().getId())
                        .orElseThrow(() -> new AppException(ErrorCode.RESOURCE_NOT_FOUND, "Không tìm thấy phòng trọ"));

                if (lockedRoom.getStatus() == RoomStatus.RENTED) {
                    throw new AppException(ErrorCode.OPERATION_NOT_ALLOWED, "Phòng trọ này vừa được cho người khác thuê. Không thể phê duyệt thêm hợp đồng!");
                }
                if (lockedRoom.getStatus() != RoomStatus.APPROVED) {
                    throw new AppException(ErrorCode.OPERATION_NOT_ALLOWED, "Phòng trọ hiện chưa sẵn sàng để cho thuê");
                }

                // Kiểm tra xem đã có hợp đồng ACTIVE nào khác cho phòng này chưa
                boolean hasOtherActiveContract = contractRepository.existsByRoomAndStatus(lockedRoom, ContractStatus.ACTIVE);
                if (hasOtherActiveContract) {
                    throw new AppException(ErrorCode.OPERATION_NOT_ALLOWED, "Phòng trọ này đã có một hợp đồng khác đang có hiệu lực");
                }

                // 2. Chuyển trạng thái phòng sang RENTED
                lockedRoom.setStatus(RoomStatus.RESERVED);
                contract.setDepositDeadline(Instant.now().plus(24, ChronoUnit.HOURS));
                roomRepository.save(lockedRoom);

                // 3. Tự động TỪ CHỐI (Auto-reject) tất cả các yêu cầu PENDING khác của phòng này
                List<Contract> competingPendingContracts = contractRepository.findByRoomAndStatusAndIdNot(
                        lockedRoom, ContractStatus.PENDING, contract.getId()
                );
                if (!competingPendingContracts.isEmpty()) {
                    for (Contract competing : competingPendingContracts) {
                        competing.setStatus(ContractStatus.REJECTED);
                        competing.setCancellationReason("Phòng trọ đã được phê duyệt cho một khách hàng khác ký hợp đồng.");
                        sendContractNotification(
                                competing.getTenant().getId(),
                                null,
                                "Yêu cầu thuê phòng không thành công",
                                "Phòng \"" + lockedRoom.getTitle() + "\" đã được duyệt cho khách hàng khác.",
                                competing.getId().toString(),
                                NotificationPriority.NORMAL
                        );
                    }
                    contractRepository.saveAll(competingPendingContracts);
                    log.info("Auto-rejected [{}] competing PENDING contracts for room [{}]", competingPendingContracts.size(), lockedRoom.getId());
                }

                sendContractNotification(
                        contract.getTenant().getId(),
                        user.getId(),
                        "Yêu cầu thuê phòng được phê duyệt",
                        "Chủ nhà " + contract.getLandlord().getFullName() + " đã duyệt yêu cầu thuê phòng \"" + contract.getRoom().getTitle() + "\". Vui lòng thanh toán cọc trong 24 giờ.",
                        contract.getId().toString(),
                        NotificationPriority.HIGH
                );

                log.info("Request [{}] accepted. Room [{}] reserved for deposit", contract.getContractCode(), lockedRoom.getId());
                break;

            case REJECTED:
                // Chỉ Chủ nhà hoặc Admin có quyền từ chối
                if (!isLandlord && !isAdmin) {
                    throw new AppException(ErrorCode.UNAUTHORIZED, "Chỉ chủ nhà hoặc quản trị viên mới có quyền từ chối yêu cầu thuê");
                }
                if (currentStatus != ContractStatus.PENDING) {
                    throw new AppException(ErrorCode.OPERATION_NOT_ALLOWED, "Chỉ có thể từ chối yêu cầu đang ở trạng thái chờ duyệt (PENDING)");
                }
                contract.setCancellationReason(request.getReason());
                sendContractNotification(
                        contract.getTenant().getId(),
                        user.getId(),
                        "Yêu cầu thuê phòng bị từ chối",
                        "Yêu cầu thuê phòng \"" + contract.getRoom().getTitle() + "\" đã bị từ chối. Lý do: " + request.getReason(),
                        contract.getId().toString(),
                        NotificationPriority.NORMAL
                );
                log.info("Contract [{}] was REJECTED by Landlord/Admin [{}]. Reason: {}", contract.getContractCode(), userEmail, request.getReason());
                break;

            case CANCELLED:
                // Người thuê hoặc Admin có quyền hủy yêu cầu khi còn PENDING
                if (!isTenant && !isAdmin) {
                    throw new AppException(ErrorCode.UNAUTHORIZED, "Bạn không có quyền hủy yêu cầu thuê phòng này");
                }
                if (contract.getDepositPaidAt() != null || (currentStatus != ContractStatus.PENDING && currentStatus != ContractStatus.AWAITING_DEPOSIT)) {
                    throw new AppException(ErrorCode.OPERATION_NOT_ALLOWED, "Chỉ được hủy yêu cầu khi chưa thanh toán cọc");
                }
                if (currentStatus == ContractStatus.AWAITING_DEPOSIT) releaseRoom(contract);
                contract.setCancellationReason(request.getReason());
                sendContractNotification(
                        contract.getLandlord().getId(),
                        user.getId(),
                        "Yêu cầu thuê phòng đã bị hủy",
                        "Khách thuê " + contract.getTenant().getFullName() + " đã hủy yêu cầu thuê phòng \"" + contract.getRoom().getTitle() + "\". Lý do: " + request.getReason(),
                        contract.getId().toString(),
                        NotificationPriority.NORMAL
                );
                log.info("Contract [{}] was CANCELLED by Tenant [{}]. Reason: {}", contract.getContractCode(), userEmail, request.getReason());
                break;

            case TERMINATED:
                throw new AppException(ErrorCode.OPERATION_NOT_ALLOWED,
                        "Không thể chấm dứt trực tiếp. Hãy gửi yêu cầu chấm dứt trước hạn để bên còn lại xác nhận.");

            case EXPIRED:
                // Admin hoặc hệ thống tự động hết hạn
                if (!isAdmin) {
                    throw new AppException(ErrorCode.UNAUTHORIZED, "Chỉ quản trị viên mới có quyền chuyển trạng thái hết hạn");
                }
                if (currentStatus != ContractStatus.ACTIVE || !contract.getEndDate().isBefore(today())) {
                    throw new AppException(ErrorCode.OPERATION_NOT_ALLOWED, "Chỉ được hết hạn hợp đồng đang hiệu lực và đã qua ngày kết thúc");
                }
                if (contract.getAgreedEndDate() != null) {
                    throw new AppException(ErrorCode.OPERATION_NOT_ALLOWED, "Hợp đồng có lịch chấm dứt đã thống nhất; hệ thống sẽ xử lý theo lịch.");
                }
                lapsePendingClosures(contract);
                releaseRoom(contract);
                String expMsg = "Hợp đồng thuê phòng \"" + contract.getRoom().getTitle() + "\" (Mã: " + contract.getContractCode() + ") đã hết hạn.";
                sendContractNotification(contract.getTenant().getId(), null, "Hợp đồng thuê phòng đã hết hạn", expMsg, contract.getId().toString(), NotificationPriority.NORMAL);
                sendContractNotification(contract.getLandlord().getId(), null, "Hợp đồng thuê phòng đã hết hạn", expMsg, contract.getId().toString(), NotificationPriority.NORMAL);
                break;

            default:
                throw new AppException(ErrorCode.OPERATION_NOT_ALLOWED, "Trạng thái chuyển đổi không hợp lệ");
        }

        contract.setStatus(targetStatus);
        Contract updated = contractRepository.save(contract);

        String actionTitle = switch (targetStatus) {
            case AWAITING_DEPOSIT -> "Duyệt yêu cầu thuê & mở đặt cọc";
            case REJECTED -> "Từ chối yêu cầu thuê phòng";
            case CANCELLED -> "Hủy yêu cầu thuê phòng";
            case EXPIRED -> "Hợp đồng hết hạn";
            default -> "Cập nhật trạng thái sang " + targetStatus;
        };
        activityLogService.logActivity(updated, user, "STATUS_" + targetStatus, actionTitle,
                request.getReason() != null && !request.getReason().isBlank() ? request.getReason() : actionTitle, null);

        return contractMapper.toContractResponse(updated);
    }

    @Override
    @Transactional
    public ContractResponse simulateDeposit(UUID contractId, String email) {
        Contract contract = getContractEntityById(contractId);
        User user = getUserByEmail(email);
        if (!contract.getTenant().getId().equals(user.getId())) {
            throw new AppException(ErrorCode.UNAUTHORIZED, "Chỉ người thuê của yêu cầu này được thanh toán cọc giả lập");
        }
        if (contract.getDepositPaidAt() != null) return contractMapper.toContractResponse(contract);
        if (contract.getStatus() != ContractStatus.AWAITING_DEPOSIT || contract.getDepositDeadline() == null
                || !contract.getDepositDeadline().isAfter(Instant.now())) {
            throw new AppException(ErrorCode.OPERATION_NOT_ALLOWED, "Yêu cầu chưa được mở đặt cọc hoặc đã quá hạn thanh toán");
        }
        Room room = roomRepository.findByIdForUpdate(contract.getRoom().getId())
                .orElseThrow(() -> new AppException(ErrorCode.RESOURCE_NOT_FOUND));
        if (room.getStatus() != RoomStatus.RESERVED || contract.getEndDate().isBefore(today())) {
            throw new AppException(ErrorCode.OPERATION_NOT_ALLOWED, "Phòng hoặc thời hạn thuê không còn phù hợp để thanh toán");
        }
        com.phongtro.backend.service.DepositFinalizer.apply(contract, room, "SIM-PAY-" + UUID.randomUUID());
        Contract saved = contractRepository.save(contract);
        sendContractNotification(
                contract.getTenant().getId(),
                null,
                "Đặt cọc thành công - Chờ ký hợp đồng",
                "Bạn đã thanh toán đặt cọc phòng \"" + contract.getRoom().getTitle() + "\". Vui lòng tiến hành ký số hợp đồng điện tử.",
                contract.getId().toString(),
                NotificationPriority.HIGH
        );
        sendContractNotification(
                contract.getLandlord().getId(),
                null,
                "Khách thuê đã thanh toán đặt cọc",
                "Khách thuê " + contract.getTenant().getFullName() + " đã thanh toán đặt cọc phòng \"" + contract.getRoom().getTitle() + "\". Vui lòng tiến hành ký số hợp đồng điện tử.",
                contract.getId().toString(),
                NotificationPriority.HIGH
        );
        return contractMapper.toContractResponse(saved);
    }

    @Override
    @Transactional
    public ContractResponse simulateSignature(UUID contractId, String email) {
        Contract contract = getContractEntityById(contractId);
        User user = getUserByEmail(email);
        boolean tenant = contract.getTenant().getId().equals(user.getId());
        boolean landlord = contract.getLandlord().getId().equals(user.getId());
        if (!tenant && !landlord) {
            throw new AppException(ErrorCode.UNAUTHORIZED, "Chỉ hai bên trong hợp đồng được ký; admin không được ký thay");
        }
        if (hasOpenClosure(contract)) {
            throw new AppException(ErrorCode.OPERATION_NOT_ALLOWED, "Đang có yêu cầu hủy chờ xác nhận, chưa thể ký hợp đồng.");
        }
        if ((contract.getStatus() == ContractStatus.AWAITING_SIGNATURES || contract.getStatus() == ContractStatus.ACTIVE)
                && (tenant ? contract.getTenantSignedAt() : contract.getLandlordSignedAt()) != null) {
            return contractMapper.toContractResponse(contract);
        }
        if (contract.getStatus() != ContractStatus.AWAITING_SIGNATURES || contract.getDepositPaidAt() == null
                || contract.getDocumentContent() == null || contract.getEndDate().isBefore(today())) {
            throw new AppException(ErrorCode.OPERATION_NOT_ALLOWED, "Chỉ được ký hợp đồng đã thanh toán cọc, đã tạo nội dung và còn thời hạn");
        }
        Room room = roomRepository.findByIdForUpdate(contract.getRoom().getId())
                .orElseThrow(() -> new AppException(ErrorCode.RESOURCE_NOT_FOUND));
        if (room.getStatus() != RoomStatus.RESERVED) {
            throw new AppException(ErrorCode.OPERATION_NOT_ALLOWED, "Phòng không còn ở trạng thái giữ chỗ cho hợp đồng");
        }
        Instant now = Instant.now();
        if (tenant) contract.setTenantSignedAt(now);
        else contract.setLandlordSignedAt(now);
        if (contract.getTenantSignedAt() != null && contract.getLandlordSignedAt() != null) {
            contract.setStatus(ContractStatus.ACTIVE);
            contract.setActivatedAt(now);
            room.setStatus(RoomStatus.RENTED);
            roomRepository.save(room);

            String activeMsg = "Hợp đồng thuê phòng \"" + contract.getRoom().getTitle() + "\" (Mã: " + contract.getContractCode() + ") đã được hai bên ký số và chính thức có hiệu lực!";
            sendContractNotification(contract.getTenant().getId(), null, "Hợp đồng chính thức có hiệu lực", activeMsg, contract.getId().toString(), NotificationPriority.HIGH);
            sendContractNotification(contract.getLandlord().getId(), null, "Hợp đồng chính thức có hiệu lực", activeMsg, contract.getId().toString(), NotificationPriority.HIGH);
        } else {
            if (tenant) {
                sendContractNotification(
                        contract.getLandlord().getId(),
                        contract.getTenant().getId(),
                        "Khách thuê đã ký hợp đồng",
                        "Khách thuê " + contract.getTenant().getFullName() + " đã ký hợp đồng \"" + contract.getContractCode() + "\". Vui lòng thực hiện ký số để hoàn tất.",
                        contract.getId().toString(),
                        NotificationPriority.HIGH
                );
            } else {
                sendContractNotification(
                        contract.getTenant().getId(),
                        contract.getLandlord().getId(),
                        "Chủ nhà đã ký hợp đồng",
                        "Chủ nhà " + contract.getLandlord().getFullName() + " đã ký hợp đồng \"" + contract.getContractCode() + "\". Vui lòng thực hiện ký số để hoàn tất.",
                        contract.getId().toString(),
                        NotificationPriority.HIGH
                );
            }
        }
        return contractMapper.toContractResponse(contractRepository.save(contract));
    }

    private static LocalDate today() {
        return LocalDate.now(java.time.ZoneId.of("Asia/Ho_Chi_Minh"));
    }

    private boolean hasOpenClosure(Contract contract) {
        return contract.getClosureRequests().stream().anyMatch(r ->
                r.getStatus() == ContractClosure.Status.PENDING || r.getStatus() == ContractClosure.Status.ACCEPTED);
    }

    private void requireParty(Contract contract, User user) {
        if (!contract.getTenant().getId().equals(user.getId()) && !contract.getLandlord().getId().equals(user.getId())) {
            throw new AppException(ErrorCode.UNAUTHORIZED, "Chỉ hai bên trong hợp đồng được gửi và phản hồi yêu cầu; không được xác nhận thay.");
        }
    }

    private void validateEndDate(Contract contract, LocalDate endDate) {
        if (endDate == null || endDate.isBefore(today()) || endDate.isBefore(contract.getStartDate())
                || !endDate.isBefore(contract.getEndDate())) {
            throw new AppException(ErrorCode.OPERATION_NOT_ALLOWED,
                    "Ngày chấm dứt phải từ hôm nay, không trước ngày bắt đầu và trước ngày hết hạn hợp đồng.");
        }
    }

    private void validateRefund(Contract contract, CreateClosureRequest request) {
        Double amount = request.getRefundAmount();
        if (request.getRefundType() == null || amount == null || !Double.isFinite(amount) || amount < 0
                || amount > contract.getDepositAmount() || request.getSettlementNote() == null || request.getSettlementNote().isBlank()) {
            throw new AppException(ErrorCode.OPERATION_NOT_ALLOWED, "Vui lòng ghi rõ phương án cọc, số tiền hoàn hợp lệ và căn cứ thỏa thuận.");
        }
        boolean valid = switch (request.getRefundType()) {
            case FULL -> Double.compare(amount, contract.getDepositAmount()) == 0;
            case NONE -> amount == 0;
            case PARTIAL -> amount > 0 && amount < contract.getDepositAmount();
        };
        if (!valid) throw new AppException(ErrorCode.OPERATION_NOT_ALLOWED, "Số tiền hoàn không khớp phương án xử lý cọc.");
    }

    @Override
    @Transactional
    public ContractResponse requestClosure(UUID id, CreateClosureRequest request, String email) {
        Contract contract = getContractEntityById(id);
        User user = getUserByEmail(email);
        requireParty(contract, user);
        boolean active = contract.getStatus() == ContractStatus.ACTIVE;
        if (!active && ((contract.getStatus() != ContractStatus.AWAITING_SIGNATURES && contract.getStatus() != ContractStatus.SIGNING_EXPIRED) || contract.getDepositPaidAt() == null)) {
            throw new AppException(ErrorCode.OPERATION_NOT_ALLOWED, "Chỉ tạo yêu cầu khi đã cọc chờ ký hoặc hợp đồng đang hiệu lực.");
        }
        if (hasOpenClosure(contract)) {
            throw new AppException(ErrorCode.OPERATION_NOT_ALLOWED, "Đã có yêu cầu đang chờ phản hồi hoặc lịch chấm dứt được chấp nhận.");
        }
        if (request.getReason() == null || request.getReason().isBlank()) {
            throw new AppException(ErrorCode.OPERATION_NOT_ALLOWED, "Vui lòng nhập lý do.");
        }
        if (active) validateEndDate(contract, request.getRequestedEndDate());
        else if (request.getRequestedEndDate() != null) {
            throw new AppException(ErrorCode.OPERATION_NOT_ALLOWED, "Yêu cầu hủy trước hiệu lực không có ngày chấm dứt.");
        }
        validateRefund(contract, request);
        contract.getClosureRequests().add(ContractClosure.builder()
                .requestId(UUID.randomUUID())
                .kind(active ? ContractClosure.Kind.EARLY_TERMINATION : ContractClosure.Kind.CANCELLATION)
                .status(ContractClosure.Status.PENDING).requestedBy(user.getId())
                .reason(request.getReason().trim()).requestedEndDate(request.getRequestedEndDate())
                .refundType(request.getRefundType()).refundAmount(request.getRefundAmount())
                .settlementNote(request.getSettlementNote().trim()).requestedAt(Instant.now()).build());
        contract.setUpdatedAt(Instant.now());
        Contract saved = contractRepository.save(contract);
        User recipient = user.getId().equals(contract.getTenant().getId()) ? contract.getLandlord() : contract.getTenant();
        sendContractNotification(
                recipient.getId(),
                user.getId(),
                active ? "Yêu cầu chấm dứt hợp đồng trước hạn" : "Yêu cầu hủy hợp đồng",
                user.getFullName() + " đã gửi yêu cầu " + (active ? "chấm dứt hợp đồng trước hạn" : "hủy hợp đồng") + " cho phòng \"" + contract.getRoom().getTitle() + "\". Lý do: " + request.getReason(),
                contract.getId().toString(),
                NotificationPriority.HIGH
        );
        return contractMapper.toContractResponse(saved);
    }

    @Override
    @Transactional
    public ContractResponse respondClosure(UUID id, UUID requestId, RespondClosureRequest request, String email) {
        Contract contract = getContractEntityById(id);
        User user = getUserByEmail(email);
        requireParty(contract, user);
        ContractClosure closure = contract.getClosureRequests().stream().filter(r -> r.getRequestId().equals(requestId))
                .findFirst().orElseThrow(() -> new AppException(ErrorCode.RESOURCE_NOT_FOUND, "Không tìm thấy yêu cầu."));
        if (closure.getRequestedBy().equals(user.getId())) {
            throw new AppException(ErrorCode.UNAUTHORIZED, "Người gửi không được tự xác nhận yêu cầu của mình.");
        }
        if (closure.getStatus() != ContractClosure.Status.PENDING || request.getAccepted() == null) {
            throw new AppException(ErrorCode.OPERATION_NOT_ALLOWED, "Yêu cầu đã được xử lý hoặc phản hồi không hợp lệ.");
        }
        boolean cancellation = closure.getKind() == ContractClosure.Kind.CANCELLATION;
        if ((cancellation && contract.getStatus() != ContractStatus.AWAITING_SIGNATURES && contract.getStatus() != ContractStatus.SIGNING_EXPIRED)
                || (!cancellation && contract.getStatus() != ContractStatus.ACTIVE)) {
            throw new AppException(ErrorCode.OPERATION_NOT_ALLOWED, "Trạng thái hợp đồng đã thay đổi, không thể xử lý yêu cầu.");
        }
        if (!request.getAccepted() && (request.getReason() == null || request.getReason().isBlank())) {
            throw new AppException(ErrorCode.OPERATION_NOT_ALLOWED, "Vui lòng nhập lý do từ chối.");
        }
        if (request.getAccepted() && !cancellation) validateEndDate(contract, closure.getRequestedEndDate());
        closure.setRespondedBy(user.getId());
        closure.setRespondedAt(Instant.now());
        closure.setResponseReason(request.getReason() == null ? null : request.getReason().trim());
        closure.setStatus(request.getAccepted() ? ContractClosure.Status.ACCEPTED : ContractClosure.Status.REJECTED);
        if (request.getAccepted()) {
            if (cancellation) {
                releaseRoom(contract);
                contract.setStatus(ContractStatus.CANCELLED);
                contract.setCancellationReason(closure.getReason());
                closure.setStatus(ContractClosure.Status.COMPLETED);
                closure.setCompletedAt(Instant.now());
            } else {
                contract.setAgreedEndDate(closure.getRequestedEndDate());
                completeScheduledClosure(contract);
            }
        }
        contract.setUpdatedAt(Instant.now());
        Contract saved = contractRepository.save(contract);
        sendContractNotification(
                closure.getRequestedBy(),
                user.getId(),
                request.getAccepted() ? "Yêu cầu hủy/chấm dứt hợp đồng được chấp nhận" : "Yêu cầu hủy/chấm dứt hợp đồng bị từ chối",
                user.getFullName() + (request.getAccepted() ? " đã chấp nhận yêu cầu của bạn." : " đã từ chối yêu cầu của bạn. Lý do: " + request.getReason()),
                contract.getId().toString(),
                NotificationPriority.HIGH
        );
        return contractMapper.toContractResponse(saved);
    }

    private boolean completeScheduledClosure(Contract contract) {
        if (contract.getStatus() != ContractStatus.ACTIVE || contract.getAgreedEndDate() == null
                || contract.getAgreedEndDate().isAfter(today())) return false;
        ContractClosure closure = contract.getClosureRequests().stream()
                .filter(r -> r.getStatus() == ContractClosure.Status.ACCEPTED && r.getKind() == ContractClosure.Kind.EARLY_TERMINATION)
                .findFirst().orElseThrow(() -> new AppException(ErrorCode.OPERATION_NOT_ALLOWED, "Thiếu thỏa thuận chấm dứt đã xác nhận."));
        releaseRoom(contract);
        contract.setStatus(ContractStatus.TERMINATED);
        contract.setTerminatedAt(Instant.now());
        contract.setCancellationReason(closure.getReason());
        closure.setStatus(ContractClosure.Status.COMPLETED);
        closure.setCompletedAt(contract.getTerminatedAt());
        return true;
    }

    private void lapsePendingClosures(Contract contract) {
        contract.getClosureRequests().stream().filter(r -> r.getStatus() == ContractClosure.Status.PENDING)
                .forEach(r -> r.setStatus(ContractClosure.Status.LAPSED));
    }

    private User getUserByEmail(String email) {
        return userRepository.findByEmail(email)
                .orElseThrow(() -> new AppException(ErrorCode.USER_NOT_FOUND));
    }

    private void releaseRoom(Contract contract) {
        Room room = roomRepository.findByIdForUpdate(contract.getRoom().getId())
                .orElseThrow(() -> new AppException(ErrorCode.RESOURCE_NOT_FOUND, "Không tìm thấy phòng trọ"));
        if ((room.getStatus() == RoomStatus.RENTED || room.getStatus() == RoomStatus.RESERVED)
                && !contractRepository.existsByRoomAndStatusInAndIdNot(room,
                    List.of(ContractStatus.ACTIVE, ContractStatus.AWAITING_DEPOSIT, ContractStatus.AWAITING_SIGNATURES), contract.getId())) {
            room.setStatus(RoomStatus.APPROVED);
            roomRepository.save(room);
        }
    }

    @Override
    @Transactional
    public void expireContract(UUID contractId) {
        Contract contract = getContractEntityById(contractId);
        if (completeScheduledClosure(contract)) {
            contractRepository.save(contract);
            return;
        }
        if (contract.getStatus() == ContractStatus.AWAITING_SIGNATURES
                && !com.phongtro.backend.service.ContractDocument.deadline(contract).isAfter(Instant.now())) {
            contract.setStatus(ContractStatus.SIGNING_EXPIRED);
            contract.setCancellationReason("Quá hạn ký hợp đồng. Hai bên cần thỏa thuận xử lý tiền cọc; chưa ghi nhận hoàn tiền.");
            releaseRoom(contract);
            contractRepository.save(contract);
            for (User party : List.of(contract.getTenant(), contract.getLandlord())) {
                sendContractNotification(party.getId(), null, "Hợp đồng đã quá hạn ký", contract.getCancellationReason(),
                        contract.getId().toString(), NotificationPriority.HIGH);
            }
            return;
        }
        boolean unpaidExpired = contract.getStatus() == ContractStatus.AWAITING_DEPOSIT
                && contract.getDepositDeadline() != null && !contract.getDepositDeadline().isAfter(Instant.now());
        if (unpaidExpired || (contract.getStatus() == ContractStatus.ACTIVE && contract.getEndDate().isBefore(today()))) {
            releaseRoom(contract);
            lapsePendingClosures(contract);
            contract.setStatus(ContractStatus.EXPIRED);
            if (unpaidExpired) {
                contract.setCancellationReason("Quá hạn thanh toán cọc 24 giờ");
                sendContractNotification(contract.getTenant().getId(), null, "Yêu cầu thuê phòng hết hạn đặt cọc", "Yêu cầu thuê phòng \"" + contract.getRoom().getTitle() + "\" đã hết hạn thanh toán cọc 24 giờ.", contract.getId().toString(), NotificationPriority.NORMAL);
                sendContractNotification(contract.getLandlord().getId(), null, "Yêu cầu thuê phòng hết hạn đặt cọc", "Yêu cầu thuê phòng \"" + contract.getRoom().getTitle() + "\" của khách đã hết hạn thanh toán cọc.", contract.getId().toString(), NotificationPriority.NORMAL);
            }
            contractRepository.save(contract);
        }
    }

    private Contract getContractEntityById(UUID contractId) {
        return contractRepository.findById(contractId)
                .orElseThrow(() -> new AppException(ErrorCode.CONTRACT_NOT_FOUND));
    }

    private void sendContractNotification(UUID recipientId, UUID senderId, String title, String content, String contractId, NotificationPriority priority) {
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
            log.warn("Failed to dispatch contract notification: {}", ex.getMessage());
        }
    }
}
