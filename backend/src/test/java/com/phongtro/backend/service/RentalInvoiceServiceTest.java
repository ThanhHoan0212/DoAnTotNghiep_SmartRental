package com.phongtro.backend.service;

import com.phongtro.backend.config.VnpayProperties;
import com.phongtro.backend.dto.invoice.InvoiceDtos.*;
import com.phongtro.backend.entity.*;
import com.phongtro.backend.exception.AppException;
import com.phongtro.backend.repository.ContractRepository;
import com.phongtro.backend.repository.RentalInvoiceAttachmentRepository;
import com.phongtro.backend.repository.RentalInvoiceRepository;
import com.phongtro.backend.repository.UserRepository;
import com.phongtro.backend.service.impl.RentalInvoiceServiceImpl;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.InjectMocks;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;

import java.time.Instant;
import java.time.LocalDate;
import java.time.YearMonth;
import java.time.ZoneId;
import java.util.*;
import org.springframework.data.domain.PageImpl;
import org.springframework.data.domain.Pageable;
import com.phongtro.backend.common.PageResponse;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.*;

@ExtendWith(MockitoExtension.class)
class RentalInvoiceServiceTest {

    @Mock
    private RentalInvoiceRepository invoiceRepository;

    @Mock
    private RentalInvoiceAttachmentRepository attachmentRepository;

    @Mock
    private ContractRepository contractRepository;

    @Mock
    private UserRepository userRepository;

    @Mock
    private VnpayProperties vnpayProperties;

    @Mock
    private NotificationService notificationService;

    @InjectMocks
    private RentalInvoiceServiceImpl invoiceService;

    private User landlord;
    private User tenant;
    private Room room;
    private Contract contract;

    @BeforeEach
    void setUp() {
        landlord = User.builder()
                .id(UUID.randomUUID())
                .email("landlord@smartrental.vn")
                .fullName("Nguyễn Văn Chủ Nhà")
                .role(Role.LANDLORD)
                .build();

        tenant = User.builder()
                .id(UUID.randomUUID())
                .email("tenant@smartrental.vn")
                .fullName("Trần Thị Khách Thuê")
                .role(Role.TENANT)
                .build();

        room = Room.builder()
                .id(UUID.randomUUID())
                .title("Phòng 301 - Tòa nhà Smart")
                .address("123 Đường Số 1, Quận 1")
                .price(3500000.0)
                .build();

        contract = Contract.builder()
                .id(UUID.randomUUID())
                .contractCode("HD-202611-TEST01")
                .room(room)
                .landlord(landlord)
                .tenant(tenant)
                .monthlyRent(3500000.0)
                .depositAmount(3500000.0)
                .status(ContractStatus.ACTIVE)
                .startDate(LocalDate.now().minusMonths(1))
                .endDate(LocalDate.now().plusMonths(5))
                .build();
        contract.setCreatedAt(Instant.parse("2026-10-31T17:00:00Z"));
    }

    private CreateInvoiceRequest invoiceFor(YearMonth month, LocalDate start, boolean issue) {
        return new CreateInvoiceRequest(contract.getId(), month.getMonthValue(), month.getYear(), start, null,
                month.plusMonths(1).atDay(5), 3500000.0, null, null, null, null,
                WaterCalculationType.BY_METER, 20.0, 25.0, null, 25000.0, null,
                null, null, null, null, null, null, null, null, null, null, issue);
    }

    @Test
    void rejectsPastAndFutureBillingMonthsEvenForDrafts() {
        when(userRepository.findByEmail(landlord.getEmail())).thenReturn(Optional.of(landlord));
        when(contractRepository.findByIdForUpdate(contract.getId())).thenReturn(Optional.of(contract));
        var current = YearMonth.now(ZoneId.of("Asia/Ho_Chi_Minh"));
        for (boolean issue : new boolean[]{false, true}) {
            var early = invoiceFor(YearMonth.of(2026, 10), null, issue);
            var late = invoiceFor(current.plusMonths(1), null, issue);
            assertTrue(assertThrows(AppException.class, () -> invoiceService.createInvoice(early, landlord.getEmail()))
                    .getMessage().contains("11/2026"));
            assertTrue(assertThrows(AppException.class, () -> invoiceService.createInvoice(late, landlord.getEmail()))
                    .getMessage().contains("chưa đến"));
        }
        var outOfRange = invoiceFor(current, current.plusMonths(1).atDay(1), false);
        assertThrows(AppException.class, () -> invoiceService.createInvoice(outOfRange, landlord.getEmail()));
        verifyNoInteractions(invoiceRepository, notificationService);
    }

    @Test
    void cannotBillTheRequestMonthIfTheContractWasCreatedLater() {
        when(userRepository.findByEmail(landlord.getEmail())).thenReturn(Optional.of(landlord));
        when(contractRepository.findByIdForUpdate(contract.getId())).thenReturn(Optional.of(contract));
        contract.setCreatedAt(Instant.parse("2026-10-31T16:59:59Z"));
        contract.setFormalizedAt(Instant.parse("2026-10-31T17:00:00Z"));
        var request = invoiceFor(YearMonth.of(2026, 10), null, true);
        assertTrue(assertThrows(AppException.class, () -> invoiceService.createInvoice(request, landlord.getEmail()))
                .getMessage().contains("11/2026"));
        verifyNoInteractions(invoiceRepository, notificationService);
    }

    @Test
    void acceptsCurrentMonthWithNextMonthDueDate() {
        when(userRepository.findByEmail(landlord.getEmail())).thenReturn(Optional.of(landlord));
        when(contractRepository.findByIdForUpdate(contract.getId())).thenReturn(Optional.of(contract));
        when(invoiceRepository.save(any())).thenAnswer(invocation -> invocation.getArgument(0));
        var current = YearMonth.now(ZoneId.of("Asia/Ho_Chi_Minh"));
        var request = invoiceFor(current, current.atDay(1), false);
        assertEquals(InvoiceStatus.DRAFT, invoiceService.createInvoice(request, landlord.getEmail()).status());
    }

    @Test
    void invalidExistingDraftCannotBeIssued() {
        var draft = sampleInvoice(InvoiceStatus.DRAFT);
        draft.setBillingYear(2025);
        when(invoiceRepository.findByIdForUpdate(draft.getId())).thenReturn(Optional.of(draft));
        when(userRepository.findByEmail(landlord.getEmail())).thenReturn(Optional.of(landlord));
        assertThrows(AppException.class, () -> invoiceService.issueInvoice(draft.getId(), landlord.getEmail()));
        verify(invoiceRepository, never()).save(any());
    }

    @Test
    @DisplayName("Tạo hóa đơn thành công và tính toán đúng số tiền điện, nước, dịch vụ")
    void testCreateInvoice_Success() {
        when(userRepository.findByEmail(landlord.getEmail())).thenReturn(Optional.of(landlord));
        when(contractRepository.findByIdForUpdate(contract.getId())).thenReturn(Optional.of(contract));
        when(invoiceRepository.existsByContractIdAndBillingMonthAndBillingYearAndStatusNot(any(), any(), any(), any())).thenReturn(false);
        when(invoiceRepository.save(any(RentalInvoice.class))).thenAnswer(invocation -> {
            RentalInvoice inv = invocation.getArgument(0);
            inv.setId(UUID.randomUUID());
            inv.setCreatedAt(Instant.now());
            return inv;
        });

        CreateInvoiceRequest req = new CreateInvoiceRequest(
                contract.getId(),
                11,
                2026,
                LocalDate.of(2026, 11, 1),
                LocalDate.of(2026, 11, 30),
                LocalDate.now(java.time.ZoneId.of("Asia/Ho_Chi_Minh")).plusDays(10),
                3500000.0,
                100.0, 150.0, 3500.0, null, // Điện: 50 kWh * 3500 = 175.000
                WaterCalculationType.BY_METER, 20.0, 25.0, null, 25000.0, null, // Nước: 5 m3 * 25000 = 125.000
                100000.0, // Internet
                30000.0,  // Rác
                1, 100000.0, // Giữ xe 1 chiếc 100.000
                50000.0,  // Phí quản lý
                0.0, null,
                50000.0, "Giảm giá khách quen", // Giảm trừ: 50.000
                "Hạn nộp mùng 5",
                true // isIssued = true
        );

        InvoiceDetailResponse resp = invoiceService.createInvoice(req, landlord.getEmail());

        assertNotNull(resp);
        assertNotNull(resp.invoiceCode());
        assertTrue(resp.invoiceCode().startsWith("INV-202611-"));
        assertEquals(InvoiceStatus.ISSUED, resp.status());
        assertEquals(3500000.0, resp.roomRentAmount());
        assertEquals(175000.0, resp.electricityAmount());
        assertEquals(125000.0, resp.waterAmount());
        assertEquals(100000.0, resp.internetAmount());
        assertEquals(30000.0, resp.garbageAmount());
        assertEquals(100000.0, resp.parkingAmount());
        assertEquals(50000.0, resp.serviceAmount());
        assertEquals(50000.0, resp.discountAmount());

        // Tổng: 3.500.000 + 175.000 + 125.000 + 100.000 + 30.000 + 100.000 + 50.000 - 50.000 = 4.030.000
        assertEquals(4030000.0, resp.totalAmount());
        verify(invoiceRepository, times(1)).save(any(RentalInvoice.class));
    }

    @Test
    @DisplayName("Ném lỗi khi chỉ số điện mới nhỏ hơn chỉ số điện cũ")
    void testCreateInvoice_InvalidElectricityIndex_ThrowsException() {
        when(userRepository.findByEmail(landlord.getEmail())).thenReturn(Optional.of(landlord));
        when(contractRepository.findByIdForUpdate(contract.getId())).thenReturn(Optional.of(contract));
        when(invoiceRepository.existsByContractIdAndBillingMonthAndBillingYearAndStatusNot(any(), any(), any(), any())).thenReturn(false);

        CreateInvoiceRequest req = new CreateInvoiceRequest(
                contract.getId(), 11, 2026, null, null, LocalDate.of(2026, 12, 5),
                3500000.0,
                150.0, 100.0, 3500.0, null, // Lỗi: 100 < 150
                WaterCalculationType.BY_METER, 20.0, 25.0, null, 25000.0, null,
                null, null, null, null, null, null, null, null, null, null, false
        );

        AppException ex = assertThrows(AppException.class, () -> invoiceService.createInvoice(req, landlord.getEmail()));
        assertEquals("Chỉ số điện mới không được nhỏ hơn chỉ số cũ.", ex.getMessage());
    }

    @Test
    @DisplayName("Chủ nhà xác nhận thanh toán tiền mặt thành công")
    void testConfirmManualPayment_Success() {
        RentalInvoice invoice = RentalInvoice.builder()
                .id(UUID.randomUUID())
                .invoiceCode("INV-202611-TEST01")
                .contract(contract)
                .room(room)
                .landlord(landlord)
                .tenant(tenant)
                .billingMonth(11)
                .billingYear(2026)
                .dueDate(LocalDate.of(2026, 12, 5))
                .totalAmount(4000000.0)
                .status(InvoiceStatus.ISSUED)
                .build();

        when(invoiceRepository.findByIdForUpdate(invoice.getId())).thenReturn(Optional.of(invoice));
        when(userRepository.findByEmail(landlord.getEmail())).thenReturn(Optional.of(landlord));
        when(invoiceRepository.save(any(RentalInvoice.class))).thenAnswer(i -> i.getArgument(0));

        ConfirmPaymentRequest req = new ConfirmPaymentRequest(
                InvoicePaymentMethod.CASH,
                4000000.0,
                "Khách thuê đã đóng tiền mặt tại phòng"
        );

        InvoiceDetailResponse resp = invoiceService.confirmManualPayment(invoice.getId(), req, landlord.getEmail());

        assertEquals(InvoiceStatus.PAID, resp.status());
        assertEquals(InvoicePaymentMethod.CASH, resp.paymentMethod());
        assertEquals(4000000.0, resp.paidAmount());
        assertNotNull(resp.paidAt());
        assertEquals("Khách thuê đã đóng tiền mặt tại phòng", resp.paymentNotes());
    }

    @Test
    @DisplayName("Gợi ý chỉ số điện nước cũ từ hóa đơn tháng trước gần nhất")
    void testGetPreviousMeterIndexes_PreFillsFromLastInvoice() {
        RentalInvoice previousInvoice = RentalInvoice.builder()
                .id(UUID.randomUUID())
                .invoiceCode("INV-202610-PREV01")
                .contract(contract)
                .billingMonth(10)
                .billingYear(2026)
                .roomRentAmount(3500000.0)
                .electricityOldIndex(100.0)
                .electricityNewIndex(180.0)
                .electricityUnitPrice(3500.0)
                .waterOldIndex(10.0)
                .waterNewIndex(18.0)
                .waterUnitPrice(25000.0)
                .waterCalculationType(WaterCalculationType.BY_METER)
                .internetAmount(100000.0)
                .garbageAmount(30000.0)
                .serviceAmount(0.0)
                .status(InvoiceStatus.PAID)
                .build();

        when(contractRepository.findById(contract.getId())).thenReturn(Optional.of(contract));
        when(userRepository.findByEmail(landlord.getEmail())).thenReturn(Optional.of(landlord));
        when(invoiceRepository.findFirstByContractIdAndStatusInOrderByBillingYearDescBillingMonthDesc(contract.getId(), List.of(InvoiceStatus.ISSUED, InvoiceStatus.OVERDUE, InvoiceStatus.PAID)))
                .thenReturn(Optional.of(previousInvoice));

        PreviousMeterIndexesResponse resp = invoiceService.getPreviousMeterIndexes(contract.getId(), landlord.getEmail());

        assertNotNull(resp);
        assertEquals(10, resp.previousMonth());
        assertEquals(2026, resp.previousYear());
        assertEquals(180.0, resp.electricityIndex()); // Số mới tháng 10 làm số cũ tháng 11
        assertEquals(18.0, resp.waterIndex());
        assertEquals(3500.0, resp.electricityUnitPrice());
        assertEquals(25000.0, resp.waterUnitPrice());
        assertEquals(3500000.0, resp.monthlyRent());
    }

    @Test
    @DisplayName("Người lập hóa đơn (Chủ nhà) xem danh sách hóa đơn đã lập và trạng thái")
    void testGetMyInvoices_AsLandlord_Success() {
        RentalInvoice inv1 = RentalInvoice.builder()
                .id(UUID.randomUUID())
                .invoiceCode("INV-202611-001")
                .contract(contract)
                .room(room)
                .landlord(landlord)
                .tenant(tenant)
                .billingMonth(11)
                .billingYear(2026)
                .totalAmount(4000000.0)
                .status(InvoiceStatus.ISSUED)
                .createdAt(Instant.now())
                .build();

        RentalInvoice inv2 = RentalInvoice.builder()
                .id(UUID.randomUUID())
                .invoiceCode("INV-202610-002")
                .contract(contract)
                .room(room)
                .landlord(landlord)
                .tenant(tenant)
                .billingMonth(10)
                .billingYear(2026)
                .totalAmount(3900000.0)
                .status(InvoiceStatus.PAID)
                .createdAt(Instant.now().minusSeconds(86400))
                .build();

        when(userRepository.findByEmail(landlord.getEmail())).thenReturn(Optional.of(landlord));
        when(invoiceRepository.findVisible(eq(landlord.getId()), isNull(), eq(contract.getId()), eq(11), eq(2026), any(LocalDate.class), eq("ISSUED"), any(Pageable.class)))
                .thenReturn(new PageImpl<>(List.of(inv1)));

        PageResponse<InvoiceSummaryResponse> result = invoiceService.getMyInvoices(
                0, 10, contract.getId(), InvoiceStatus.ISSUED, 11, 2026, landlord.getEmail()
        );

        assertNotNull(result);
        assertEquals(1, result.getContent().size());
        assertEquals("INV-202611-001", result.getContent().get(0).invoiceCode());
        assertEquals(InvoiceStatus.ISSUED, result.getContent().get(0).status());
        assertEquals("Đã phát hành - Chờ thanh toán", result.getContent().get(0).statusDisplayName());
    }

    @Test
    @DisplayName("Người lập hóa đơn (Quản trị viên) xem hóa đơn đã lập và trạng thái")
    void testGetMyInvoices_AsAdmin_Success() {
        User admin = User.builder()
                .id(UUID.randomUUID())
                .email("admin@smartrental.vn")
                .fullName("Quản Trị Viên")
                .role(Role.ADMIN)
                .build();

        RentalInvoice inv = RentalInvoice.builder()
                .id(UUID.randomUUID())
                .invoiceCode("INV-202611-ADMIN01")
                .contract(contract)
                .room(room)
                .landlord(landlord)
                .tenant(tenant)
                .billingMonth(11)
                .billingYear(2026)
                .totalAmount(4500000.0)
                .paidAmount(4500000.0)
                .status(InvoiceStatus.PAID)
                .createdAt(Instant.now())
                .build();

        when(userRepository.findByEmail(admin.getEmail())).thenReturn(Optional.of(admin));
        when(invoiceRepository.findVisible(isNull(), isNull(), isNull(), eq(11), eq(2026), any(LocalDate.class), eq("PAID"), any(Pageable.class)))
                .thenReturn(new PageImpl<>(List.of(inv)));

        PageResponse<InvoiceSummaryResponse> result = invoiceService.getMyInvoices(
                0, 10, null, InvoiceStatus.PAID, 11, 2026, admin.getEmail()
        );

        assertNotNull(result);
        assertEquals(1, result.getContent().size());
        assertEquals("INV-202611-ADMIN01", result.getContent().get(0).invoiceCode());
        assertEquals(InvoiceStatus.PAID, result.getContent().get(0).status());
        assertEquals("Đã thanh toán", result.getContent().get(0).statusDisplayName());
    }

    private RentalInvoice sampleInvoice(InvoiceStatus status) {
        return RentalInvoice.builder().id(UUID.randomUUID()).invoiceCode("INV-TEST")
                .contract(contract).room(room).landlord(landlord).tenant(tenant)
                .billingMonth(11).billingYear(2026).totalAmount(2450000.0)
                .status(status).dueDate(LocalDate.of(2026, 12, 14)).build();
    }

    @Test
    void rejectMissingPartialExcessAndNonManualReceiptsWithoutWriting() {
        var invoice = sampleInvoice(InvoiceStatus.ISSUED);
        when(invoiceRepository.findByIdForUpdate(invoice.getId())).thenReturn(Optional.of(invoice));
        when(userRepository.findByEmail(landlord.getEmail())).thenReturn(Optional.of(landlord));

        for (Double amount : new Double[] {null, -1.0, 0.0, 1000000.0, 2450000.01, 3450000.0, Double.NaN}) {
            var request = new ConfirmPaymentRequest(InvoicePaymentMethod.CASH, amount, null);
            assertThrows(AppException.class, () -> invoiceService.confirmManualPayment(
                    invoice.getId(), request, landlord.getEmail()));
        }
        var online = new ConfirmPaymentRequest(InvoicePaymentMethod.VNPAY, 2450000.0, null);
        assertThrows(AppException.class, () -> invoiceService.confirmManualPayment(
                invoice.getId(), online, landlord.getEmail()));
        assertEquals(InvoiceStatus.ISSUED, invoice.getStatus());
        assertNull(invoice.getPaidAmount());
        assertNull(invoice.getPaidAt());
        verify(invoiceRepository, never()).save(any());
        verifyNoInteractions(notificationService);
    }

    @Test
    void draftAndCancelledDraftRemainPrivateAndCannotBePaid() {
        var draft = sampleInvoice(InvoiceStatus.DRAFT);
        var id = draft.getId();
        String ref = "INVTESTDRAFT";
        draft.setPaymentReference(ref);
        when(userRepository.findByEmail(landlord.getEmail())).thenReturn(Optional.of(landlord));
        when(userRepository.findByEmail(tenant.getEmail())).thenReturn(Optional.of(tenant));
        when(invoiceRepository.findById(id)).thenReturn(Optional.of(draft));
        when(invoiceRepository.findByIdForUpdate(id)).thenReturn(Optional.of(draft));
        when(invoiceRepository.findByReferenceForUpdate(ref)).thenReturn(Optional.of(draft));
        when(invoiceRepository.findByPaymentReference(ref)).thenReturn(Optional.of(draft));
        when(vnpayProperties.getPayUrl()).thenReturn("https://sandbox.vnpayment.vn/paymentv2/vpcpay.html");
        when(invoiceRepository.save(draft)).thenReturn(draft);
        var request = new ConfirmPaymentRequest(InvoicePaymentMethod.BANK_TRANSFER, 2450000.0, null);

        assertThrows(AppException.class, () -> invoiceService.getInvoiceDetail(id, tenant.getEmail()));
        assertThrows(AppException.class, () -> invoiceService.getInvoiceByPaymentReference(ref, tenant.getEmail()));
        assertThrows(AppException.class, () -> invoiceService.downloadAttachment(id, UUID.randomUUID(), tenant.getEmail()));
        assertThrows(AppException.class, () -> invoiceService.confirmManualPayment(id, request, landlord.getEmail()));
        assertThrows(AppException.class, () -> invoiceService.createVnpayPayment(id, tenant.getEmail(), "127.0.0.1"));
        assertThrows(AppException.class, () -> invoiceService.confirmVnpayPaymentSandbox(id, ref, tenant.getEmail()));
        assertThrows(AppException.class, () -> invoiceService.processVnpayReturn(Map.of("vnp_TxnRef", ref), tenant.getEmail()));
        assertNull(draft.getPaidAt());
        verify(invoiceRepository, never()).save(any());

        assertEquals(InvoiceStatus.CANCELLED, invoiceService.cancelInvoice(id, null, landlord.getEmail()).status());
        assertThrows(AppException.class, () -> invoiceService.getInvoiceDetail(id, tenant.getEmail()));
        assertThrows(AppException.class, () -> invoiceService.confirmManualPayment(id, request, landlord.getEmail()));
        verifyNoInteractions(notificationService);
    }

    @Test
    void lateStartsAfterDueDateAndNeverOverridesDraftOrSettledStates() {
        var invoice = sampleInvoice(InvoiceStatus.ISSUED);
        var due = invoice.getDueDate();
        assertEquals(InvoiceStatus.ISSUED, invoice.displayStatus(due.minusDays(1)));
        assertEquals(InvoiceStatus.ISSUED, invoice.displayStatus(due));
        assertEquals(InvoiceStatus.OVERDUE, invoice.displayStatus(due.plusDays(1)));
        invoice.setStatus(InvoiceStatus.OVERDUE);
        assertEquals(InvoiceStatus.ISSUED, invoice.displayStatus(due));
        for (var state : List.of(InvoiceStatus.DRAFT, InvoiceStatus.CANCELLED, InvoiceStatus.PAID)) {
            invoice.setStatus(state);
            invoice.setPaidAmount(state == InvoiceStatus.PAID ? invoice.getTotalAmount() : null);
            assertEquals(state, invoice.displayStatus(due.plusDays(1)));
        }
    }

    @Test
    void historicalInconsistentPaymentRequiresReviewWithoutChangingTheRecord() {
        var invoice = sampleInvoice(InvoiceStatus.PAID);
        for (Double received : new Double[] { null, 1000000.0, 2500000.0 }) {
            invoice.setPaidAmount(received);
            assertEquals(InvoiceStatus.REVIEW, invoice.displayStatus(invoice.getDueDate()));
            assertEquals(InvoiceStatus.PAID, invoice.getStatus());
            assertEquals(received, invoice.getPaidAmount());
        }
    }

    @Test
    void testProcessVnpayReturn_Success() {
        String reference = "INVTEST12345678";
        RentalInvoice inv = RentalInvoice.builder()
                .id(UUID.randomUUID())
                .invoiceCode("INV-202611-PAY01")
                .contract(contract)
                .room(room)
                .landlord(landlord)
                .tenant(tenant)
                .billingMonth(11)
                .billingYear(2026)
                .totalAmount(3500000.0)
                .paymentReference(reference)
                .status(InvoiceStatus.ISSUED)
                .createdAt(Instant.now())
                .build();

        when(invoiceRepository.findByReferenceForUpdate(reference)).thenReturn(Optional.of(inv));
        when(userRepository.findByEmail(tenant.getEmail())).thenReturn(Optional.of(tenant));
        when(invoiceRepository.save(any(RentalInvoice.class))).thenAnswer(i -> i.getArgument(0));

        Map<String, String> fields = new HashMap<>();
        fields.put("vnp_TxnRef", reference);
        fields.put("vnp_ResponseCode", "00");
        fields.put("vnp_TransactionStatus", "00");
        fields.put("vnp_TransactionNo", "14567890");

        when(vnpayProperties.getHashSecret()).thenReturn("invoice-test");
        when(vnpayProperties.getTmnCode()).thenReturn("TEST");
        fields.put("vnp_TmnCode", "TEST");
        fields.put("vnp_Amount", "100000000");
        fields.put("vnp_SecureHash", VnpaySigner.sign(fields, "invoice-test"));
        assertThrows(AppException.class, () -> invoiceService.processVnpayReturn(fields, tenant.getEmail()));
        assertEquals(InvoiceStatus.ISSUED, inv.getStatus());
        fields.put("vnp_Amount", "350000000");
        assertThrows(AppException.class, () -> invoiceService.processVnpayReturn(fields, tenant.getEmail()));
        fields.put("vnp_TransactionStatus", "02");
        fields.put("vnp_SecureHash", VnpaySigner.sign(fields, "invoice-test"));
        assertEquals(InvoiceStatus.ISSUED, invoiceService.processVnpayReturn(fields, tenant.getEmail()).status());
        fields.put("vnp_TransactionStatus", "00");
        fields.put("vnp_SecureHash", VnpaySigner.sign(fields, "invoice-test"));
        InvoiceDetailResponse response = invoiceService.processVnpayReturn(fields, tenant.getEmail());

        assertNotNull(response);
        assertEquals(InvoiceStatus.PAID, response.status());
        assertEquals(3500000.0, response.paidAmount());
        verify(invoiceRepository, times(1)).save(any(RentalInvoice.class));
    }

    @Test
    void testConfirmVnpayPaymentSandbox_AutoGenerateRef() {
        UUID invoiceId = UUID.randomUUID();
        RentalInvoice inv = RentalInvoice.builder()
                .id(invoiceId)
                .invoiceCode("INV-202611-SANDBOX01")
                .contract(contract)
                .room(room)
                .landlord(landlord)
                .tenant(tenant)
                .billingMonth(11)
                .billingYear(2026)
                .totalAmount(4200000.0)
                .paymentReference(null)
                .status(InvoiceStatus.ISSUED)
                .createdAt(Instant.now())
                .build();

        when(invoiceRepository.findByIdForUpdate(invoiceId)).thenReturn(Optional.of(inv));
        when(userRepository.findByEmail(tenant.getEmail())).thenReturn(Optional.of(tenant));
        when(invoiceRepository.save(any(RentalInvoice.class))).thenAnswer(i -> i.getArgument(0));

        when(vnpayProperties.getPayUrl()).thenReturn("https://sandbox.vnpayment.vn/paymentv2/vpcpay.html");
        InvoiceDetailResponse response = invoiceService.confirmVnpayPaymentSandbox(invoiceId, null, tenant.getEmail());

        assertNotNull(response);
        assertEquals(InvoiceStatus.PAID, response.status());
        assertNotNull(inv.getPaymentReference());
        assertTrue(inv.getPaymentReference().startsWith("INV"));
    }
}
