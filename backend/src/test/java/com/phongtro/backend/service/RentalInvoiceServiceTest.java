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
    }

    @Test
    @DisplayName("Tạo hóa đơn thành công và tính toán đúng số tiền điện, nước, dịch vụ")
    void testCreateInvoice_Success() {
        when(userRepository.findByEmail(landlord.getEmail())).thenReturn(Optional.of(landlord));
        when(contractRepository.findById(contract.getId())).thenReturn(Optional.of(contract));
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
                LocalDate.of(2026, 12, 5),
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
        when(contractRepository.findById(contract.getId())).thenReturn(Optional.of(contract));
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

        when(invoiceRepository.findById(invoice.getId())).thenReturn(Optional.of(invoice));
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
        when(invoiceRepository.findFirstByContractIdAndStatusNotOrderByBillingYearDescBillingMonthDesc(contract.getId(), InvoiceStatus.CANCELLED))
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
        when(invoiceRepository.findLandlordInvoices(eq(landlord.getId()), eq(contract.getId()), eq(InvoiceStatus.ISSUED), eq(11), eq(2026), any(Pageable.class)))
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
                .status(InvoiceStatus.PAID)
                .createdAt(Instant.now())
                .build();

        when(userRepository.findByEmail(admin.getEmail())).thenReturn(Optional.of(admin));
        when(invoiceRepository.findAllAdminInvoices(eq(null), eq(InvoiceStatus.PAID), eq(11), eq(2026), any(Pageable.class)))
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

        when(invoiceRepository.findByPaymentReference(reference)).thenReturn(Optional.of(inv));
        when(userRepository.findByEmail(tenant.getEmail())).thenReturn(Optional.of(tenant));
        when(invoiceRepository.save(any(RentalInvoice.class))).thenAnswer(i -> i.getArgument(0));

        Map<String, String> fields = new HashMap<>();
        fields.put("vnp_TxnRef", reference);
        fields.put("vnp_ResponseCode", "00");
        fields.put("vnp_TransactionStatus", "00");
        fields.put("vnp_TransactionNo", "14567890");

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

        when(invoiceRepository.findById(invoiceId)).thenReturn(Optional.of(inv));
        when(userRepository.findByEmail(tenant.getEmail())).thenReturn(Optional.of(tenant));
        when(invoiceRepository.save(any(RentalInvoice.class))).thenAnswer(i -> i.getArgument(0));

        InvoiceDetailResponse response = invoiceService.confirmVnpayPaymentSandbox(invoiceId, null, tenant.getEmail());

        assertNotNull(response);
        assertEquals(InvoiceStatus.PAID, response.status());
        assertNotNull(inv.getPaymentReference());
        assertTrue(inv.getPaymentReference().startsWith("INV"));
    }
}
