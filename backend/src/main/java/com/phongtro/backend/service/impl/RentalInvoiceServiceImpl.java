package com.phongtro.backend.service.impl;

import com.phongtro.backend.config.VnpayProperties;
import com.phongtro.backend.dto.invoice.InvoiceDtos.*;
import com.phongtro.backend.entity.*;
import com.phongtro.backend.exception.AppException;
import com.phongtro.backend.exception.ErrorCode;
import com.phongtro.backend.repository.ContractRepository;
import com.phongtro.backend.repository.RentalInvoiceAttachmentRepository;
import com.phongtro.backend.repository.RentalInvoiceRepository;
import com.phongtro.backend.repository.UserRepository;
import com.phongtro.backend.service.RentalInvoiceService;
import com.phongtro.backend.service.VnpaySigner;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.PageRequest;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.multipart.MultipartFile;

import java.io.IOException;
import java.time.Instant;
import java.time.LocalDate;
import java.time.YearMonth;
import java.time.ZoneId;
import java.time.format.DateTimeFormatter;
import java.util.*;

import com.phongtro.backend.service.NotificationService;
import com.phongtro.backend.dto.notification.NotificationDtos.SendNotificationCommand;
import com.phongtro.backend.entity.NotificationPriority;
import com.phongtro.backend.entity.NotificationType;

@Service
@RequiredArgsConstructor
@Slf4j
public class RentalInvoiceServiceImpl implements RentalInvoiceService {

    private final RentalInvoiceRepository invoiceRepository;
    private final RentalInvoiceAttachmentRepository attachmentRepository;
    private final ContractRepository contractRepository;
    private final UserRepository userRepository;
    private final VnpayProperties vnpayProperties;
    private final NotificationService notificationService;

    private static final ZoneId ZONE = ZoneId.of("Asia/Ho_Chi_Minh");
    private static final DateTimeFormatter VNPAY_DATE_FORMAT =
            DateTimeFormatter.ofPattern("yyyyMMddHHmmss").withZone(ZONE);

    private static void validateBillingPeriod(Contract contract, Integer year, Integer month,
                                              LocalDate start, LocalDate end) {
        // The row starts as a rental request. DepositFinalizer creates the actual contract later.
        Instant created = contract.getFormalizedAt() != null ? contract.getFormalizedAt() : contract.getCreatedAt();
        if (created == null) {
            throw new AppException(ErrorCode.OPERATION_NOT_ALLOWED, "Chưa xác định được tháng tạo hợp đồng.");
        }
        if (year == null || year < 2020 || year > 9999 || month == null || month < 1 || month > 12) {
            throw new AppException(ErrorCode.OPERATION_NOT_ALLOWED, "Kỳ hóa đơn không hợp lệ.");
        }
        YearMonth first = YearMonth.from(created.atZone(ZONE));
        YearMonth last = YearMonth.now(ZONE);
        YearMonth period = YearMonth.of(year, month);
        if (period.isBefore(first)) {
            throw new AppException(ErrorCode.OPERATION_NOT_ALLOWED,
                    "Không thể lập hóa đơn trước tháng tạo hợp đồng (" + first.format(DateTimeFormatter.ofPattern("MM/yyyy")) + ").");
        }
        if (period.isAfter(last)) {
            throw new AppException(ErrorCode.OPERATION_NOT_ALLOWED, "Không thể lập hóa đơn cho tháng chưa đến.");
        }
        // Service dates can span months. Payment itself can be due next month.
        if (start != null && end != null && start.isAfter(end)) {
            throw new AppException(ErrorCode.OPERATION_NOT_ALLOWED, "Ngày bắt đầu kỳ tính tiền phải trước hoặc bằng ngày kết thúc.");
        }
        for (LocalDate date : new LocalDate[]{start, end}) {
            if (date != null && (date.isBefore(first.atDay(1)) || date.isAfter(last.atEndOfMonth()))) {
                throw new AppException(ErrorCode.OPERATION_NOT_ALLOWED,
                        "Ngày tính tiền phải nằm trong khoảng từ tháng tạo hợp đồng đến hết tháng hiện tại.");
            }
        }
    }

    @Override
    @Transactional
    public InvoiceDetailResponse createInvoice(CreateInvoiceRequest request, String email) {
        User user = getUser(email);
        Contract contract = contractRepository.findByIdForUpdate(request.contractId())
                .orElseThrow(() -> new AppException(ErrorCode.CONTRACT_NOT_FOUND));

        // Kiểm tra quyền: Chỉ chủ nhà của hợp đồng hoặc ADMIN mới được lập hóa đơn
        boolean isLandlord = contract.getLandlord().getId().equals(user.getId());
        if (!isLandlord && user.getRole() != Role.ADMIN) {
            throw new AppException(ErrorCode.UNAUTHORIZED, "Chỉ chủ nhà mới có quyền lập hóa đơn cho hợp đồng này.");
        }

        // Hợp đồng phải đang có hiệu lực (ACTIVE)
        if (contract.getStatus() != ContractStatus.ACTIVE) {
            throw new AppException(ErrorCode.OPERATION_NOT_ALLOWED, "Chỉ có thể lập hóa đơn cho hợp đồng đang hoạt động (ACTIVE).");
        }

        validateBillingPeriod(contract, request.billingYear(), request.billingMonth(),
                request.periodStartDate(), request.periodEndDate());

        // Kiểm tra trùng kỳ hóa đơn (Tháng/Năm) đã lập chưa
        boolean exists = invoiceRepository.existsByContractIdAndBillingMonthAndBillingYearAndStatusNot(
                contract.getId(), request.billingMonth(), request.billingYear(), InvoiceStatus.CANCELLED);
        if (exists) {
            throw new AppException(ErrorCode.OPERATION_NOT_ALLOWED,
                    String.format("Hóa đơn kỳ Tháng %02d/%d của hợp đồng này đã tồn tại trong hệ thống.",
                            request.billingMonth(), request.billingYear()));
        }

        // Tính toán các khoản
        double roomRent = request.roomRentAmount() != null && request.roomRentAmount() >= 0
                ? request.roomRentAmount() : (contract.getMonthlyRent() != null ? contract.getMonthlyRent() : 0.0);

        // Điện
        Double eOld = request.electricityOldIndex();
        Double eNew = request.electricityNewIndex();
        Double eUnit = request.electricityUnitPrice() != null ? Math.max(0.0, request.electricityUnitPrice()) : 0.0;
        Double eUsage = 0.0;
        Double eAmount = 0.0;
        if (eOld != null && eNew != null) {
            if (eNew < eOld) {
                throw new AppException(ErrorCode.VALIDATION_FAILED, "Chỉ số điện mới không được nhỏ hơn chỉ số cũ.");
            }
            eUsage = eNew - eOld;
            eAmount = eUsage * eUnit;
        }

        // Nước
        WaterCalculationType wType = request.waterCalculationType() != null
                ? request.waterCalculationType() : WaterCalculationType.BY_METER;
        Double wOld = request.waterOldIndex();
        Double wNew = request.waterNewIndex();
        Double wUnit = request.waterUnitPrice() != null ? Math.max(0.0, request.waterUnitPrice()) : 0.0;
        Double wUsage = request.waterUsage() != null ? Math.max(0.0, request.waterUsage()) : 0.0;
        Double wAmount = 0.0;

        if (wType == WaterCalculationType.BY_METER) {
            if (wOld != null && wNew != null) {
                if (wNew < wOld) {
                    throw new AppException(ErrorCode.VALIDATION_FAILED, "Chỉ số nước mới không được nhỏ hơn chỉ số cũ.");
                }
                wUsage = wNew - wOld;
                wAmount = wUsage * wUnit;
            }
        } else if (wType == WaterCalculationType.PER_PERSON) {
            wAmount = (wUsage > 0 ? wUsage : 1.0) * wUnit;
        } else { // FIXED_ROOM
            wAmount = wUnit;
        }

        // Dịch vụ
        double internet = request.internetAmount() != null ? Math.max(0.0, request.internetAmount()) : 0.0;
        double garbage = request.garbageAmount() != null ? Math.max(0.0, request.garbageAmount()) : 0.0;
        int parkingCount = request.parkingCount() != null ? Math.max(0, request.parkingCount()) : 0;
        double parkingAmount = request.parkingAmount() != null ? Math.max(0.0, request.parkingAmount()) : 0.0;
        double service = request.serviceAmount() != null ? Math.max(0.0, request.serviceAmount()) : 0.0;
        double other = request.otherAmount() != null ? Math.max(0.0, request.otherAmount()) : 0.0;
        double discount = request.discountAmount() != null ? Math.max(0.0, request.discountAmount()) : 0.0;

        double total = roomRent + eAmount + wAmount + internet + garbage + parkingAmount + service + other - discount;
        total = roundedVnd(total);

        // Sinh mã hóa đơn: INV-YYYYMM-XXXXXX
        String randomSuffix = UUID.randomUUID().toString().replace("-", "").substring(0, 6).toUpperCase();
        String invoiceCode = String.format("INV-%d%02d-%s", request.billingYear(), request.billingMonth(), randomSuffix);

        InvoiceStatus initialStatus = Boolean.TRUE.equals(request.isIssued()) ? InvoiceStatus.ISSUED : InvoiceStatus.DRAFT;

        RentalInvoice invoice = RentalInvoice.builder()
                .invoiceCode(invoiceCode)
                .contract(contract)
                .room(contract.getRoom())
                .landlord(contract.getLandlord())
                .tenant(contract.getTenant())
                .billingMonth(request.billingMonth())
                .billingYear(request.billingYear())
                .periodStartDate(request.periodStartDate())
                .periodEndDate(request.periodEndDate())
                .dueDate(request.dueDate())
                .roomRentAmount(roomRent)
                .electricityOldIndex(eOld)
                .electricityNewIndex(eNew)
                .electricityUsage(eUsage)
                .electricityUnitPrice(eUnit)
                .electricityAmount(eAmount)
                .electricityMeterImageUrl(request.electricityMeterImageUrl())
                .waterCalculationType(wType)
                .waterOldIndex(wOld)
                .waterNewIndex(wNew)
                .waterUsage(wUsage)
                .waterUnitPrice(wUnit)
                .waterAmount(wAmount)
                .waterMeterImageUrl(request.waterMeterImageUrl())
                .internetAmount(internet)
                .garbageAmount(garbage)
                .parkingCount(parkingCount)
                .parkingAmount(parkingAmount)
                .serviceAmount(service)
                .otherAmount(other)
                .otherDescription(request.otherDescription())
                .discountAmount(discount)
                .discountReason(request.discountReason())
                .totalAmount(total)
                .status(initialStatus)
                .notes(request.notes())
                .build();

        RentalInvoice saved = invoiceRepository.save(invoice);
        log.info("Đã tạo hóa đơn {} (Kỳ {}/{}) cho hợp đồng {}", saved.getInvoiceCode(), saved.getBillingMonth(), saved.getBillingYear(), contract.getContractCode());

        if (saved.getStatus() == InvoiceStatus.ISSUED) notifyIssued(saved);
        return toDetailResponse(saved);
    }

    @Override
    @Transactional
    public InvoiceDetailResponse updateInvoice(UUID id, UpdateInvoiceRequest request, String email) {
        RentalInvoice invoice = lockedInvoice(id);
        User user = getUser(email);
        checkLandlordOrAdmin(invoice, user);

        if (invoice.getStatus() == InvoiceStatus.PAID || invoice.getStatus() == InvoiceStatus.CANCELLED) {
            throw new AppException(ErrorCode.OPERATION_NOT_ALLOWED, "Không thể chỉnh sửa hóa đơn đã thanh toán hoặc đã hủy.");
        }

        if (invoice.getStatus() == InvoiceStatus.DRAFT || request.periodStartDate() != null || request.periodEndDate() != null) {
            validateBillingPeriod(invoice.getContract(), invoice.getBillingYear(), invoice.getBillingMonth(),
                    request.periodStartDate() != null ? request.periodStartDate() : invoice.getPeriodStartDate(),
                    request.periodEndDate() != null ? request.periodEndDate() : invoice.getPeriodEndDate());
        }

        // Cập nhật các trường
        if (request.roomRentAmount() != null && request.roomRentAmount() >= 0) {
            invoice.setRoomRentAmount(request.roomRentAmount());
        }
        if (request.periodStartDate() != null) invoice.setPeriodStartDate(request.periodStartDate());
        if (request.periodEndDate() != null) invoice.setPeriodEndDate(request.periodEndDate());
        if (request.dueDate() != null) invoice.setDueDate(request.dueDate());

        // Điện
        Double eOld = request.electricityOldIndex() != null ? request.electricityOldIndex() : invoice.getElectricityOldIndex();
        Double eNew = request.electricityNewIndex() != null ? request.electricityNewIndex() : invoice.getElectricityNewIndex();
        Double eUnit = request.electricityUnitPrice() != null ? Math.max(0.0, request.electricityUnitPrice()) : invoice.getElectricityUnitPrice();
        Double eUsage = 0.0;
        Double eAmount = 0.0;
        if (eOld != null && eNew != null) {
            if (eNew < eOld) throw new AppException(ErrorCode.VALIDATION_FAILED, "Chỉ số điện mới không được nhỏ hơn chỉ số cũ.");
            eUsage = eNew - eOld;
            eAmount = eUsage * eUnit;
        }
        invoice.setElectricityOldIndex(eOld);
        invoice.setElectricityNewIndex(eNew);
        invoice.setElectricityUsage(eUsage);
        invoice.setElectricityUnitPrice(eUnit);
        invoice.setElectricityAmount(eAmount);
        if (request.electricityMeterImageUrl() != null) invoice.setElectricityMeterImageUrl(request.electricityMeterImageUrl());

        // Nước
        WaterCalculationType wType = request.waterCalculationType() != null ? request.waterCalculationType() : invoice.getWaterCalculationType();
        Double wOld = request.waterOldIndex() != null ? request.waterOldIndex() : invoice.getWaterOldIndex();
        Double wNew = request.waterNewIndex() != null ? request.waterNewIndex() : invoice.getWaterNewIndex();
        Double wUnit = request.waterUnitPrice() != null ? Math.max(0.0, request.waterUnitPrice()) : invoice.getWaterUnitPrice();
        Double wUsage = request.waterUsage() != null ? Math.max(0.0, request.waterUsage()) : (invoice.getWaterUsage() != null ? invoice.getWaterUsage() : 0.0);
        Double wAmount = 0.0;

        if (wType == WaterCalculationType.BY_METER) {
            if (wOld != null && wNew != null) {
                if (wNew < wOld) throw new AppException(ErrorCode.VALIDATION_FAILED, "Chỉ số nước mới không được nhỏ hơn chỉ số cũ.");
                wUsage = wNew - wOld;
                wAmount = wUsage * wUnit;
            }
        } else if (wType == WaterCalculationType.PER_PERSON) {
            wAmount = (wUsage > 0 ? wUsage : 1.0) * wUnit;
        } else {
            wAmount = wUnit;
        }
        invoice.setWaterCalculationType(wType);
        invoice.setWaterOldIndex(wOld);
        invoice.setWaterNewIndex(wNew);
        invoice.setWaterUsage(wUsage);
        invoice.setWaterUnitPrice(wUnit);
        invoice.setWaterAmount(wAmount);
        if (request.waterMeterImageUrl() != null) invoice.setWaterMeterImageUrl(request.waterMeterImageUrl());

        // Dịch vụ
        if (request.internetAmount() != null) invoice.setInternetAmount(Math.max(0.0, request.internetAmount()));
        if (request.garbageAmount() != null) invoice.setGarbageAmount(Math.max(0.0, request.garbageAmount()));
        if (request.parkingCount() != null) invoice.setParkingCount(Math.max(0, request.parkingCount()));
        if (request.parkingAmount() != null) invoice.setParkingAmount(Math.max(0.0, request.parkingAmount()));
        if (request.serviceAmount() != null) invoice.setServiceAmount(Math.max(0.0, request.serviceAmount()));
        if (request.otherAmount() != null) invoice.setOtherAmount(Math.max(0.0, request.otherAmount()));
        if (request.otherDescription() != null) invoice.setOtherDescription(request.otherDescription());
        if (request.discountAmount() != null) invoice.setDiscountAmount(Math.max(0.0, request.discountAmount()));
        if (request.discountReason() != null) invoice.setDiscountReason(request.discountReason());
        if (request.notes() != null) invoice.setNotes(request.notes());

        double total = invoice.getRoomRentAmount() + invoice.getElectricityAmount() + invoice.getWaterAmount()
                + invoice.getInternetAmount() + invoice.getGarbageAmount() + invoice.getParkingAmount()
                + invoice.getServiceAmount() + invoice.getOtherAmount() - invoice.getDiscountAmount();
        invoice.setTotalAmount(roundedVnd(total));

        boolean publishing = Boolean.TRUE.equals(request.isIssued()) && invoice.getStatus() == InvoiceStatus.DRAFT;
        if (publishing) invoice.setStatus(InvoiceStatus.ISSUED);

        RentalInvoice updated = invoiceRepository.save(invoice);
        if (publishing) notifyIssued(updated);
        log.info("Cập nhật hóa đơn {} thành công", updated.getInvoiceCode());
        return toDetailResponse(updated);
    }

    @Override
    @Transactional
    public InvoiceDetailResponse issueInvoice(UUID id, String email) {
        RentalInvoice invoice = lockedInvoice(id);
        User user = getUser(email);
        checkLandlordOrAdmin(invoice, user);

        if (invoice.getStatus() != InvoiceStatus.DRAFT) {
            throw new AppException(ErrorCode.OPERATION_NOT_ALLOWED, "Chỉ có thể phát hành hóa đơn đang ở trạng thái Bản nháp (DRAFT).");
        }

        validateBillingPeriod(invoice.getContract(), invoice.getBillingYear(), invoice.getBillingMonth(),
                invoice.getPeriodStartDate(), invoice.getPeriodEndDate());
        invoice.setStatus(InvoiceStatus.ISSUED);
        RentalInvoice saved = invoiceRepository.save(invoice);
        log.info("Phát hành hóa đơn {}", saved.getInvoiceCode());

        notifyIssued(saved);
        return toDetailResponse(saved);
    }

    private void notifyIssued(RentalInvoice saved) {
        sendInvoiceNotification(saved,
                String.format("Hóa đơn tiền trọ Kỳ %02d/%d", saved.getBillingMonth(), saved.getBillingYear()),
                String.format("Chủ nhà đã phát hành hóa đơn %s cho phòng \"%s\". Tổng tiền: %,.0f VNĐ. Hạn nộp: %s.",
                        saved.getInvoiceCode(), saved.getRoom().getTitle(), saved.getTotalAmount(),
                        saved.getDueDate() != null ? saved.getDueDate() : "Theo quy định"),
                NotificationType.INVOICE);
    }

    @Override
    @Transactional
    public InvoiceDetailResponse cancelInvoice(UUID id, String reason, String email) {
        RentalInvoice invoice = lockedInvoice(id);
        User user = getUser(email);
        checkLandlordOrAdmin(invoice, user);

        if (invoice.getStatus() == InvoiceStatus.PAID) {
            throw new AppException(ErrorCode.OPERATION_NOT_ALLOWED, "Không thể hủy hóa đơn đã thanh toán thành công.");
        }

        if (invoice.getStatus() == InvoiceStatus.CANCELLED) return toDetailResponse(invoice);
        invoice.setCancelledAsDraft(invoice.getStatus() == InvoiceStatus.DRAFT);
        invoice.setStatus(InvoiceStatus.CANCELLED);
        if (reason != null && !reason.isBlank()) {
            invoice.setNotes((invoice.getNotes() != null ? invoice.getNotes() + " | " : "") + "Lý do hủy: " + reason.trim());
        }
        RentalInvoice saved = invoiceRepository.save(invoice);
        log.info("Hủy hóa đơn {}", saved.getInvoiceCode());

        sendInvoiceNotification(saved,
                "Hóa đơn tiền trọ đã bị hủy",
                String.format("Hóa đơn %s (Kỳ %02d/%d) đã bị chủ nhà hủy. Lý do: %s.",
                        saved.getInvoiceCode(), saved.getBillingMonth(), saved.getBillingYear(),
                        reason != null && !reason.isBlank() ? reason : "Không có lý do"),
                NotificationType.INVOICE);

        return toDetailResponse(saved);
    }

    @Override
    @Transactional
    public InvoiceDetailResponse confirmManualPayment(UUID id, ConfirmPaymentRequest request, String email) {
        RentalInvoice invoice = lockedInvoice(id);
        User user = getUser(email);
        checkLandlordOrAdmin(invoice, user);

        requirePayable(invoice);
        if (request.paymentMethod() != InvoicePaymentMethod.CASH
                && request.paymentMethod() != InvoicePaymentMethod.BANK_TRANSFER) {
            throw new AppException(ErrorCode.VALIDATION_FAILED, "Chọn tiền mặt hoặc chuyển khoản khi xác nhận thủ công.");
        }
        Double paidAmt = request.paidAmount();
        if (paidAmt == null || !Double.isFinite(paidAmt) || paidAmt < 0 || !paidAmt.equals(invoice.getTotalAmount())) {
            throw new AppException(ErrorCode.VALIDATION_FAILED, "Chỉ xác nhận khi số tiền thực thu bằng tổng hóa đơn.");
        }
        invoice.setStatus(InvoiceStatus.PAID);
        invoice.setPaymentMethod(request.paymentMethod());
        invoice.setPaidAt(Instant.now());
        invoice.setPaidAmount(paidAmt);
        invoice.setPaymentNotes(request.paymentNotes());

        RentalInvoice saved = invoiceRepository.save(invoice);
        log.info("Chủ nhà đã xác nhận thanh toán tiền mặt/chuyển khoản cho hóa đơn {}: {} VNĐ", saved.getInvoiceCode(), paidAmt);

        sendInvoiceNotification(saved,
                "Xác nhận thanh toán tiền trọ thành công",
                String.format("Chủ nhà đã xác nhận thanh toán %,.0f VNĐ cho hóa đơn %s qua hình thức %s.",
                        paidAmt, saved.getInvoiceCode(), saved.getPaymentMethod().getDisplayName()),
                NotificationType.PAYMENT);

        return toDetailResponse(saved);
    }

    @Override
    @Transactional(readOnly = true)
    public InvoiceDetailResponse getInvoiceDetail(UUID id, String email) {
        RentalInvoice invoice = getInvoice(id);
        User user = getUser(email);
        checkAccess(invoice, user);
        return toDetailResponse(invoice);
    }

    @Override
    @Transactional(readOnly = true)
    public List<InvoiceSummaryResponse> getInvoicesByContract(UUID contractId, String email) {
        Contract contract = getContract(contractId);
        User user = getUser(email);
        boolean isParty = contract.getTenant().getId().equals(user.getId()) || contract.getLandlord().getId().equals(user.getId());
        if (!isParty && user.getRole() != Role.ADMIN) {
            throw new AppException(ErrorCode.UNAUTHORIZED, "Bạn không có quyền xem hóa đơn của hợp đồng này.");
        }

        List<RentalInvoice> list = invoiceRepository.findByContractIdOrderByBillingYearDescBillingMonthDesc(contractId);
        boolean manager = user.getRole() == Role.ADMIN || contract.getLandlord().getId().equals(user.getId());
        LocalDate today = LocalDate.now(ZONE);
        return list.stream().filter(i -> manager || i.visibleToTenant())
                .map(i -> toSummaryResponse(i, today)).toList();
    }

    @Override
    @Transactional(readOnly = true)
    public InvoicePage getMyInvoices(int page, int size, UUID contractId, InvoiceStatus status, Integer month, Integer year, String email) {
        return invoicePage(getUser(email), page, size, contractId, status, month, year);
    }

    @Override
    @Transactional(readOnly = true)
    public InvoicePage getAllInvoicesAdmin(int page, int size, UUID contractId, InvoiceStatus status, Integer month, Integer year, String email) {
        User user = getUser(email);
        if (user.getRole() != Role.ADMIN) {
            throw new AppException(ErrorCode.UNAUTHORIZED, "Chỉ Quản trị viên mới có quyền xem toàn bộ hóa đơn.");
        }
        return invoicePage(user, page, size, contractId, status, month, year);
    }

    private InvoicePage invoicePage(User user, int page, int size, UUID contractId, InvoiceStatus status,
                                    Integer month, Integer year) {
        UUID landlord = user.getRole() == Role.LANDLORD ? user.getId() : null;
        UUID tenant = user.getRole() != Role.ADMIN && landlord == null ? user.getId() : null;
        LocalDate today = LocalDate.now(ZONE);
        Page<RentalInvoice> rows = invoiceRepository.findVisible(landlord, tenant, contractId, month, year, today,
                status == null ? null : status.name(), PageRequest.of(Math.max(0, page), Math.max(1, size)));
        Map<InvoiceStatus, InvoiceTotals> totals = new EnumMap<>(InvoiceStatus.class);
        for (var row : invoiceRepository.totals(landlord, tenant, contractId, month, year, today)) {
            totals.put(InvoiceStatus.valueOf(row.getState()),
                    new InvoiceTotals(row.getQuantity(), row.getBilled(), row.getReceived()));
        }
        return new InvoicePage(rows.map(i -> toSummaryResponse(i, today)), totals);
    }

    @Override
    @Transactional(readOnly = true)
    public PreviousMeterIndexesResponse getPreviousMeterIndexes(UUID contractId, String email) {
        Contract contract = getContract(contractId);
        User user = getUser(email);
        boolean isParty = contract.getTenant().getId().equals(user.getId()) || contract.getLandlord().getId().equals(user.getId());
        if (!isParty && user.getRole() != Role.ADMIN) {
            throw new AppException(ErrorCode.UNAUTHORIZED, "Bạn không có quyền truy cập hợp đồng này.");
        }

        Optional<RentalInvoice> prevOpt = invoiceRepository
                .findFirstByContractIdAndStatusInOrderByBillingYearDescBillingMonthDesc(contractId,
                        List.of(InvoiceStatus.ISSUED, InvoiceStatus.OVERDUE, InvoiceStatus.PAID));

        if (prevOpt.isEmpty()) {
            return PreviousMeterIndexesResponse.builder()
                    .contractId(contractId)
                    .electricityIndex(0.0)
                    .electricityUnitPrice(3500.0) // default 3,500đ / kWh
                    .waterIndex(0.0)
                    .waterUnitPrice(25000.0)      // default 25,000đ / m3
                    .waterCalculationType(WaterCalculationType.BY_METER)
                    .monthlyRent(contract.getMonthlyRent())
                    .internetAmount(100000.0)
                    .garbageAmount(30000.0)
                    .serviceAmount(0.0)
                    .build();
        }

        RentalInvoice prev = prevOpt.get();
        return PreviousMeterIndexesResponse.builder()
                .contractId(contractId)
                .previousMonth(prev.getBillingMonth())
                .previousYear(prev.getBillingYear())
                .electricityIndex(prev.getElectricityNewIndex() != null ? prev.getElectricityNewIndex() : 0.0)
                .electricityUnitPrice(prev.getElectricityUnitPrice())
                .waterIndex(prev.getWaterNewIndex() != null ? prev.getWaterNewIndex() : 0.0)
                .waterUnitPrice(prev.getWaterUnitPrice())
                .waterCalculationType(prev.getWaterCalculationType())
                .monthlyRent(prev.getRoomRentAmount())
                .internetAmount(prev.getInternetAmount())
                .garbageAmount(prev.getGarbageAmount())
                .serviceAmount(prev.getServiceAmount())
                .build();
    }

    @Override
    @Transactional
    public VnpayInvoicePaymentResponse createVnpayPayment(UUID id, String email, String ip) {
        RentalInvoice invoice = lockedInvoice(id);
        checkTenantOrAdmin(invoice, getUser(email));
        requirePayable(invoice);

        long amount = vnpayAmount(invoice);
        if (amount < 5000) {
            throw new AppException(ErrorCode.VALIDATION_FAILED, "Số tiền hóa đơn tối thiểu để thanh toán qua VNPAY là 5.000 VNĐ.");
        }

        String reference = "INV" + UUID.randomUUID().toString().replace("-", "").substring(0, 15).toUpperCase();
        invoice.setPaymentReference(reference);

        Instant now = Instant.now();
        Instant expiresAt = now.plusSeconds(900); // 15 phút hiệu lực

        Map<String, String> fields = new TreeMap<>();
        fields.put("vnp_Version", "2.1.0");
        fields.put("vnp_Command", "pay");
        fields.put("vnp_TmnCode", vnpayProperties.getTmnCode());
        fields.put("vnp_Amount", Long.toString(amount * 100));
        fields.put("vnp_CurrCode", "VND");
        fields.put("vnp_TxnRef", reference);
        fields.put("vnp_OrderInfo", "Thanh toan hoa don phong tro " + invoice.getInvoiceCode());
        fields.put("vnp_OrderType", "billpayment");
        fields.put("vnp_Locale", "vn");
        fields.put("vnp_ReturnUrl", vnpayProperties.getReturnUrl());
        fields.put("vnp_IpAddr", (ip != null && !ip.contains(":") && !ip.isBlank()) ? ip : "127.0.0.1");
        fields.put("vnp_CreateDate", VNPAY_DATE_FORMAT.format(now));
        fields.put("vnp_ExpireDate", VNPAY_DATE_FORMAT.format(expiresAt));

        String queryUrl = VnpaySigner.query(fields);
        String secureHash = VnpaySigner.sign(fields, vnpayProperties.getHashSecret());
        String paymentUrl = vnpayProperties.getPayUrl() + "?" + queryUrl + "&vnp_SecureHash=" + secureHash;

        invoiceRepository.save(invoice);
        log.info("Tạo liên kết thanh toán VNPAY cho hóa đơn {}: txnRef={}", invoice.getInvoiceCode(), reference);

        return VnpayInvoicePaymentResponse.builder()
                .paymentUrl(paymentUrl)
                .paymentReference(reference)
                .amount(amount)
                .expiresAt(expiresAt)
                .build();
    }

    @Override
    @Transactional
    public InvoiceDetailResponse confirmVnpayPaymentSandbox(String reference, String email) {
        return confirmVnpayPaymentSandbox(null, reference, email);
    }

    @Override
    @Transactional
    public InvoiceDetailResponse confirmVnpayPaymentSandbox(UUID invoiceId, String reference, String email) {
        String url = vnpayProperties.getPayUrl();
        if (url == null || !url.startsWith("https://sandbox.vnpayment.vn/")) {
            throw new AppException(ErrorCode.OPERATION_NOT_ALLOWED, "Xác nhận thử chỉ dành cho VNPAY Sandbox.");
        }
        RentalInvoice invoice = reference != null && !reference.isBlank()
                ? lockedByReference(reference) : lockedInvoice(invoiceId);
        checkTenantOrAdmin(invoice, getUser(email));
        if (invoiceId != null && !invoiceId.equals(invoice.getId())) {
            throw new AppException(ErrorCode.VALIDATION_FAILED, "Mã giao dịch không khớp hóa đơn.");
        }
        if (invoice.getStatus() == InvoiceStatus.PAID) return toDetailResponse(invoice);
        requirePayable(invoice);
        if (invoice.getPaymentReference() == null || invoice.getPaymentReference().isBlank()) {
            invoice.setPaymentReference("INV" + UUID.randomUUID().toString().replace("-", "").substring(0, 15).toUpperCase());
        }
        return recordVnpay(invoice, "VNPAY Sandbox", invoice.getPaymentReference());
    }

    @Override
    @Transactional
    public InvoiceDetailResponse processVnpayReturn(Map<String, String> fields, String email) {
        RentalInvoice invoice = lockedByReference(fields.get("vnp_TxnRef"));
        checkTenantOrAdmin(invoice, getUser(email));
        if (invoice.getStatus() == InvoiceStatus.PAID) return toDetailResponse(invoice);
        requirePayable(invoice);
        String secret = vnpayProperties.getHashSecret();
        String merchant = vnpayProperties.getTmnCode();
        if (secret == null || secret.isBlank() || merchant == null || merchant.isBlank()
                || !merchant.equals(fields.get("vnp_TmnCode")) || !VnpaySigner.valid(fields, secret)) {
            throw new AppException(ErrorCode.VALIDATION_FAILED, "Không xác thực được phản hồi VNPAY.");
        }
        if (!"00".equals(fields.get("vnp_ResponseCode")) || !"00".equals(fields.get("vnp_TransactionStatus"))) {
            return toDetailResponse(invoice);
        }
        String expected = Long.toString(vnpayAmount(invoice) * 100);
        if (!expected.equals(fields.get("vnp_Amount"))) {
            throw new AppException(ErrorCode.VALIDATION_FAILED, "Số tiền VNPAY không khớp với hóa đơn.");
        }
        return recordVnpay(invoice, "VNPAY", fields.getOrDefault("vnp_TransactionNo", invoice.getPaymentReference()));
    }

    private InvoiceDetailResponse recordVnpay(RentalInvoice invoice, String channel, String transactionNo) {
        invoice.setStatus(InvoiceStatus.PAID);
        invoice.setPaymentMethod(InvoicePaymentMethod.VNPAY);
        invoice.setPaidAt(Instant.now());
        invoice.setPaidAmount(invoice.getTotalAmount());
        invoice.setPaymentNotes("Thanh toán qua " + channel + " (Mã GD: " + transactionNo + ")");
        RentalInvoice saved = invoiceRepository.save(invoice);
        sendInvoiceNotification(saved, "Thanh toán " + channel + " thành công",
                String.format("Hóa đơn %s đã được thanh toán qua %s với số tiền %,.0f VNĐ.",
                        saved.getInvoiceCode(), channel, saved.getPaidAmount()), NotificationType.PAYMENT);
        return toDetailResponse(saved);
    }

    @Override
    @Transactional(readOnly = true)
    public InvoiceDetailResponse getInvoiceByPaymentReference(String reference, String email) {
        RentalInvoice invoice = invoiceRepository.findByPaymentReference(reference)
                .orElseThrow(() -> new AppException(ErrorCode.RESOURCE_NOT_FOUND, "Không tìm thấy hóa đơn có mã tham chiếu " + reference));
        User user = getUser(email);
        checkAccess(invoice, user);
        return toDetailResponse(invoice);
    }

    @Override
    @Transactional
    public InvoiceAttachmentResponse uploadAttachment(UUID id, String attachmentType, MultipartFile file, String email) {
        RentalInvoice invoice = getInvoice(id);
        User user = getUser(email);
        checkAccess(invoice, user);

        if (file == null || file.isEmpty()) {
            throw new AppException(ErrorCode.VALIDATION_FAILED, "Tập tin không được để trống.");
        }
        if (file.getSize() > 25 * 1024 * 1024) {
            throw new AppException(ErrorCode.VALIDATION_FAILED, "Dung lượng tập tin vượt quá 25MB.");
        }

        byte[] bytes;
        try {
            bytes = file.getBytes();
        } catch (IOException e) {
            log.error("Lỗi đọc tệp đính kèm hóa đơn:", e);
            throw new AppException(ErrorCode.UNCATEGORIZED_EXCEPTION, "Không thể đọc dữ liệu tập tin.");
        }

        RentalInvoiceAttachment attachment = RentalInvoiceAttachment.builder()
                .invoice(invoice)
                .attachmentType(attachmentType != null ? attachmentType : "METER_IMAGE")
                .fileName(file.getOriginalFilename() != null ? file.getOriginalFilename() : "dinh_kem_hoa_don")
                .fileType(file.getContentType() != null ? file.getContentType() : "application/octet-stream")
                .fileSize(file.getSize())
                .fileData(bytes)
                .build();

        RentalInvoiceAttachment saved = attachmentRepository.save(attachment);
        return InvoiceAttachmentResponse.builder()
                .id(saved.getId())
                .attachmentType(saved.getAttachmentType())
                .fileName(saved.getFileName())
                .fileType(saved.getFileType())
                .fileSize(saved.getFileSize())
                .createdAt(saved.getCreatedAt())
                .build();
    }

    @Override
    @Transactional(readOnly = true)
    public byte[] downloadAttachment(UUID id, UUID attachmentId, String email) {
        RentalInvoice invoice = getInvoice(id);
        User user = getUser(email);
        checkAccess(invoice, user);

        RentalInvoiceAttachment att = attachmentRepository.findById(attachmentId)
                .orElseThrow(() -> new AppException(ErrorCode.RESOURCE_NOT_FOUND, "Không tìm thấy tệp đính kèm."));

        if (!att.getInvoice().getId().equals(id)) {
            throw new AppException(ErrorCode.RESOURCE_NOT_FOUND, "Tệp đính kèm không thuộc hóa đơn này.");
        }
        return att.getFileData();
    }

    @Override
    @Transactional(readOnly = true)
    public String getAttachmentContentType(UUID id, UUID attachmentId) {
        RentalInvoiceAttachment att = attachmentRepository.findById(attachmentId)
                .orElseThrow(() -> new AppException(ErrorCode.RESOURCE_NOT_FOUND, "Không tìm thấy tệp đính kèm."));
        return att.getFileType();
    }

    @Override
    @Transactional(readOnly = true)
    public String getAttachmentFileName(UUID id, UUID attachmentId) {
        RentalInvoiceAttachment att = attachmentRepository.findById(attachmentId)
                .orElseThrow(() -> new AppException(ErrorCode.RESOURCE_NOT_FOUND, "Không tìm thấy tệp đính kèm."));
        return att.getFileName();
    }

    // --- Helper Methods ---

    private static long vnpayAmount(RentalInvoice invoice) {
        Double amount = invoice.getTotalAmount();
        if (amount == null || !Double.isFinite(amount) || amount != Math.rint(amount)
                || amount < 0 || amount > Long.MAX_VALUE / 100) {
            throw new AppException(ErrorCode.VALIDATION_FAILED, "Kiểm tra lại tổng hóa đơn trước khi tạo giao dịch VNPAY.");
        }
        return amount.longValue();
    }

    private static double roundedVnd(double amount) {
        if (!Double.isFinite(amount)) throw new AppException(ErrorCode.VALIDATION_FAILED, "Tổng hóa đơn không hợp lệ.");
        return Math.round(Math.max(0, amount));
    }

    private static void requirePayable(RentalInvoice invoice) {
        if (invoice.getStatus() != InvoiceStatus.ISSUED && invoice.getStatus() != InvoiceStatus.OVERDUE) {
            throw new AppException(ErrorCode.OPERATION_NOT_ALLOWED, "Chỉ được thu hóa đơn đã phát hành và chưa thanh toán.");
        }
    }

    private RentalInvoice lockedInvoice(UUID id) {
        if (id == null) throw new AppException(ErrorCode.VALIDATION_FAILED, "Thiếu mã hóa đơn.");
        return invoiceRepository.findByIdForUpdate(id)
                .orElseThrow(() -> new AppException(ErrorCode.RESOURCE_NOT_FOUND, "Không tìm thấy hóa đơn."));
    }

    private RentalInvoice lockedByReference(String reference) {
        if (reference == null || reference.isBlank()) {
            throw new AppException(ErrorCode.VALIDATION_FAILED, "Thiếu mã giao dịch thanh toán.");
        }
        return invoiceRepository.findByReferenceForUpdate(reference)
                .orElseThrow(() -> new AppException(ErrorCode.RESOURCE_NOT_FOUND, "Không tìm thấy giao dịch hóa đơn."));
    }

    private RentalInvoice getInvoice(UUID id) {
        return invoiceRepository.findById(id)
                .orElseThrow(() -> new AppException(ErrorCode.RESOURCE_NOT_FOUND, "Không tìm thấy hóa đơn có ID: " + id));
    }

    private Contract getContract(UUID id) {
        return contractRepository.findById(id)
                .orElseThrow(() -> new AppException(ErrorCode.CONTRACT_NOT_FOUND, "Không tìm thấy hợp đồng: " + id));
    }

    private User getUser(String email) {
        return userRepository.findByEmail(email)
                .orElseThrow(() -> new AppException(ErrorCode.USER_NOT_FOUND, "Không tìm thấy thông tin người dùng: " + email));
    }

    private void checkAccess(RentalInvoice invoice, User user) {
        if (user.getRole() == Role.ADMIN || invoice.getLandlord().getId().equals(user.getId())) return;
        if (!invoice.visibleToTenant()) {
            throw new AppException(ErrorCode.RESOURCE_NOT_FOUND, "Không tìm thấy hóa đơn.");
        }
        if (!invoice.getTenant().getId().equals(user.getId())) {
            throw new AppException(ErrorCode.UNAUTHORIZED, "Bạn không có quyền truy cập hóa đơn này.");
        }
    }

    private void checkLandlordOrAdmin(RentalInvoice invoice, User user) {
        boolean isLandlord = invoice.getLandlord().getId().equals(user.getId());
        if (!isLandlord && user.getRole() != Role.ADMIN) {
            throw new AppException(ErrorCode.UNAUTHORIZED, "Chỉ chủ nhà mới có quyền thực hiện thao tác này.");
        }
    }

    private void checkTenantOrAdmin(RentalInvoice invoice, User user) {
        boolean isTenant = invoice.getTenant().getId().equals(user.getId());
        if (!isTenant && user.getRole() != Role.ADMIN) {
            throw new AppException(ErrorCode.UNAUTHORIZED, "Chỉ người thuê phòng mới có quyền thực hiện thanh toán hóa đơn này.");
        }
    }

    private InvoiceSummaryResponse toSummaryResponse(RentalInvoice i, LocalDate today) {
        InvoiceStatus state = i.displayStatus(today);
        return InvoiceSummaryResponse.builder()
                .id(i.getId())
                .invoiceCode(i.getInvoiceCode())
                .contractId(i.getContract().getId())
                .contractCode(i.getContract().getContractCode())
                .roomId(i.getRoom().getId())
                .roomTitle(i.getRoom().getTitle())
                .roomAddress(i.getRoom().getAddress())
                .billingMonth(i.getBillingMonth())
                .billingYear(i.getBillingYear())
                .dueDate(i.getDueDate())
                .totalAmount(i.getTotalAmount())
                .paidAmount(i.getPaidAmount())
                .status(state)
                .statusDisplayName(state.getDisplayName())
                .paymentMethod(i.getPaymentMethod())
                .paymentMethodDisplayName(i.getPaymentMethod() != null ? i.getPaymentMethod().getDisplayName() : null)
                .paidAt(i.getPaidAt())
                .landlordName(i.getLandlord().getFullName())
                .tenantName(i.getTenant().getFullName())
                .createdAt(i.getCreatedAt())
                .build();
    }

    private InvoiceDetailResponse toDetailResponse(RentalInvoice i) {
        InvoiceStatus state = i.displayStatus(LocalDate.now(ZONE));
        List<InvoiceAttachmentResponse> atts = i.getAttachments() != null ? i.getAttachments().stream()
                .map(a -> InvoiceAttachmentResponse.builder()
                        .id(a.getId())
                        .attachmentType(a.getAttachmentType())
                        .fileName(a.getFileName())
                        .fileType(a.getFileType())
                        .fileSize(a.getFileSize())
                        .createdAt(a.getCreatedAt())
                        .build())
                .toList() : Collections.emptyList();

        return InvoiceDetailResponse.builder()
                .id(i.getId())
                .invoiceCode(i.getInvoiceCode())
                .contractId(i.getContract().getId())
                .contractCode(i.getContract().getContractCode())
                .roomId(i.getRoom().getId())
                .roomTitle(i.getRoom().getTitle())
                .roomAddress(i.getRoom().getAddress())
                .landlordId(i.getLandlord().getId())
                .landlordName(i.getLandlord().getFullName())
                .landlordEmail(i.getLandlord().getEmail())
                .landlordPhone(i.getLandlord().getPhone())
                .tenantId(i.getTenant().getId())
                .tenantName(i.getTenant().getFullName())
                .tenantEmail(i.getTenant().getEmail())
                .tenantPhone(i.getTenant().getPhone())
                .billingMonth(i.getBillingMonth())
                .billingYear(i.getBillingYear())
                .periodStartDate(i.getPeriodStartDate())
                .periodEndDate(i.getPeriodEndDate())
                .dueDate(i.getDueDate())
                .roomRentAmount(i.getRoomRentAmount())
                .electricityOldIndex(i.getElectricityOldIndex())
                .electricityNewIndex(i.getElectricityNewIndex())
                .electricityUsage(i.getElectricityUsage())
                .electricityUnitPrice(i.getElectricityUnitPrice())
                .electricityAmount(i.getElectricityAmount())
                .electricityMeterImageUrl(i.getElectricityMeterImageUrl())
                .waterCalculationType(i.getWaterCalculationType())
                .waterCalculationTypeDisplayName(i.getWaterCalculationType() != null ? i.getWaterCalculationType().getDisplayName() : null)
                .waterOldIndex(i.getWaterOldIndex())
                .waterNewIndex(i.getWaterNewIndex())
                .waterUsage(i.getWaterUsage())
                .waterUnitPrice(i.getWaterUnitPrice())
                .waterAmount(i.getWaterAmount())
                .waterMeterImageUrl(i.getWaterMeterImageUrl())
                .internetAmount(i.getInternetAmount())
                .garbageAmount(i.getGarbageAmount())
                .parkingCount(i.getParkingCount())
                .parkingAmount(i.getParkingAmount())
                .serviceAmount(i.getServiceAmount())
                .otherAmount(i.getOtherAmount())
                .otherDescription(i.getOtherDescription())
                .discountAmount(i.getDiscountAmount())
                .discountReason(i.getDiscountReason())
                .totalAmount(i.getTotalAmount())
                .status(state)
                .statusDisplayName(state.getDisplayName())
                .paymentMethod(i.getPaymentMethod())
                .paymentMethodDisplayName(i.getPaymentMethod() != null ? i.getPaymentMethod().getDisplayName() : null)
                .paymentReference(i.getPaymentReference())
                .paidAt(i.getPaidAt())
                .paidAmount(i.getPaidAmount())
                .paymentNotes(i.getPaymentNotes())
                .notes(i.getNotes())
                .attachments(atts)
                .createdAt(i.getCreatedAt())
                .updatedAt(i.getUpdatedAt())
                .build();
    }

    private void sendInvoiceNotification(RentalInvoice invoice, String title, String content, NotificationType type) {
        try {
            if (invoice.getTenant() == null || !invoice.visibleToTenant()) return;
            notificationService.sendNotification(SendNotificationCommand.builder()
                    .recipientId(invoice.getTenant().getId())
                    .senderId(invoice.getLandlord() != null ? invoice.getLandlord().getId() : null)
                    .title(title)
                    .content(content)
                    .type(type)
                    .targetType("INVOICE")
                    .targetId(invoice.getId().toString())
                    .actionUrl("/invoices?contractId=" + (invoice.getContract() != null ? invoice.getContract().getId() : ""))
                    .priority(NotificationPriority.HIGH)
                    .build());
        } catch (Exception e) {
            log.error("Lỗi khi bắn thông báo đa kênh cho hóa đơn {}: {}", invoice.getInvoiceCode(), e.getMessage());
        }
    }
}
