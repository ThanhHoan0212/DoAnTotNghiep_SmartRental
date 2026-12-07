package com.phongtro.backend.service;

import com.phongtro.backend.dto.dispute.DisputeDtos.*;
import com.phongtro.backend.entity.*;
import com.phongtro.backend.exception.AppException;
import com.phongtro.backend.exception.ErrorCode;
import com.phongtro.backend.repository.ContractDisputeAttachmentRepository;
import com.phongtro.backend.repository.ContractDisputeMessageRepository;
import com.phongtro.backend.repository.ContractDisputeRepository;
import com.phongtro.backend.repository.ContractRepository;
import com.phongtro.backend.repository.UserRepository;
import com.phongtro.backend.service.impl.ContractDisputeServiceImpl;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.InjectMocks;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.mock.web.MockMultipartFile;

import java.time.Instant;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.List;
import java.util.Optional;
import java.util.UUID;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.*;

@ExtendWith(MockitoExtension.class)
class ContractDisputeServiceTest {

    @Mock
    private ContractDisputeRepository disputeRepository;

    @Mock
    private ContractDisputeMessageRepository messageRepository;

    @Mock
    private ContractDisputeAttachmentRepository attachmentRepository;

    @Mock
    private ContractRepository contractRepository;

    @Mock
    private UserRepository userRepository;

    @Mock
    private com.phongtro.backend.repository.SupportComplaintRepository supportComplaintRepository;

    @Mock
    private com.phongtro.backend.service.ContractActivityLogService activityLogService;

    @InjectMocks
    private ContractDisputeServiceImpl disputeService;

    private User tenant;
    private User landlord;
    private User outsider;
    private User admin;
    private Contract contract;
    private ContractClosure closureRequest;

    @BeforeEach
    void setUp() {
        tenant = User.builder()
                .id(UUID.randomUUID())
                .email("tenant@smartrental.vn")
                .fullName("Nguyễn Văn Thuê")
                .role(Role.TENANT)
                .build();

        landlord = User.builder()
                .id(UUID.randomUUID())
                .email("landlord@smartrental.vn")
                .fullName("Trần Thị Chủ")
                .role(Role.LANDLORD)
                .build();

        outsider = User.builder()
                .id(UUID.randomUUID())
                .email("outsider@smartrental.vn")
                .fullName("Người Lạ")
                .role(Role.TENANT)
                .build();

        admin = User.builder()
                .id(UUID.randomUUID())
                .email("admin@smartrental.vn")
                .fullName("Hòa Giải Viên BQT")
                .role(Role.ADMIN)
                .build();

        Room room = Room.builder()
                .id(UUID.randomUUID())
                .title("Phòng 301 - Tòa nhà Smart")
                .build();

        closureRequest = ContractClosure.builder()
                .requestId(UUID.randomUUID())
                .kind(ContractClosure.Kind.EARLY_TERMINATION)
                .status(ContractClosure.Status.PENDING)
                .requestedBy(tenant.getId())
                .reason("Cần chuyển công tác sớm")
                .requestedEndDate(LocalDate.now().plusDays(15))
                .refundType(ContractClosure.Refund.PARTIAL)
                .refundAmount(2000000.0)
                .settlementNote("Đề xuất trừ 1 triệu do trả phòng sớm")
                .requestedAt(Instant.now())
                .build();

        List<ContractClosure> closures = new ArrayList<>();
        closures.add(closureRequest);

        contract = Contract.builder()
                .id(UUID.randomUUID())
                .contractCode("HD-202611-TEST01")
                .tenant(tenant)
                .landlord(landlord)
                .room(room)
                .status(ContractStatus.ACTIVE)
                .monthlyRent(4500000.0)
                .depositAmount(3000000.0)
                .depositPaidAt(Instant.now().minusSeconds(86400 * 30))
                .startDate(LocalDate.now().minusMonths(1))
                .endDate(LocalDate.now().plusMonths(5))
                .closureRequests(closures)
                .build();
    }

    @Test
    @DisplayName("1. Người thuê tạo tranh chấp tiền đặt cọc thành công - Hợp đồng vẫn giữ nguyên trạng thái ACTIVE")
    void testTenantCreateDisputeSuccess() {
        when(contractRepository.findById(contract.getId())).thenReturn(Optional.of(contract));
        when(userRepository.findByEmail(tenant.getEmail())).thenReturn(Optional.of(tenant));

        when(disputeRepository.save(any(ContractDispute.class))).thenAnswer(invocation -> {
            ContractDispute cd = invocation.getArgument(0);
            cd.setId(UUID.randomUUID());
            return cd;
        });

        when(disputeRepository.findById(any())).thenAnswer(invocation -> {
            ContractDispute cd = ContractDispute.builder()
                    .id(invocation.getArgument(0))
                    .disputeCode("TC-202611-AAA111")
                    .contract(contract)
                    .creator(tenant)
                    .respondent(landlord)
                    .disputeType(DisputeType.DEPOSIT)
                    .title("Tranh chấp tiền cọc bảo chứng")
                    .description("Chủ nhà muốn trừ 2 triệu tiền cọc vô lý")
                    .claimAmount(2000000.0)
                    .status(DisputeStatus.OPEN)
                    .messages(new ArrayList<>())
                    .attachments(new ArrayList<>())
                    .createdAt(Instant.now())
                    .updatedAt(Instant.now())
                    .build();
            return Optional.of(cd);
        });

        CreateDisputeRequest request = new CreateDisputeRequest(
                DisputeType.DEPOSIT,
                "Tranh chấp tiền cọc bảo chứng",
                "Chủ nhà muốn trừ 2 triệu tiền cọc vô lý",
                2000000.0,
                "Yêu cầu hoàn trả đủ tiền cọc",
                null,
                List.of("https://example.com/receipt.pdf")
        );

        DisputeDetailResponse response = disputeService.createDispute(contract.getId(), request, tenant.getEmail());

        assertNotNull(response);
        assertEquals(DisputeType.DEPOSIT, response.disputeType());
        assertEquals(DisputeStatus.OPEN, response.status());
        assertEquals("Người thuê", response.creatorRole());
        assertEquals(contract.getStatus(), ContractStatus.ACTIVE); // Req 8: Hợp đồng giữ nguyên ACTIVE
        verify(disputeRepository, times(1)).save(any(ContractDispute.class));
        verify(messageRepository, times(1)).save(any(ContractDisputeMessage.class));
        verify(attachmentRepository, times(1)).save(any(ContractDisputeAttachment.class));
    }

    @Test
    @DisplayName("2. Chủ nhà tạo tranh chấp hư hỏng tài sản và liên kết hồ sơ chấm dứt hợp đồng đang có")
    void testLandlordCreateDisputeLinkedToClosure() {
        when(contractRepository.findById(contract.getId())).thenReturn(Optional.of(contract));
        when(userRepository.findByEmail(landlord.getEmail())).thenReturn(Optional.of(landlord));

        when(disputeRepository.save(any(ContractDispute.class))).thenAnswer(invocation -> {
            ContractDispute cd = invocation.getArgument(0);
            cd.setId(UUID.randomUUID());
            return cd;
        });

        when(disputeRepository.findById(any())).thenAnswer(invocation -> {
            ContractDispute cd = ContractDispute.builder()
                    .id(invocation.getArgument(0))
                    .disputeCode("TC-202611-BBB222")
                    .contract(contract)
                    .closureRequestId(closureRequest.getRequestId())
                    .creator(landlord)
                    .respondent(tenant)
                    .disputeType(DisputeType.PROPERTY_DAMAGE)
                    .title("Hư hỏng máy lạnh và sàn gỗ khi trả phòng")
                    .description("Người thuê làm vỡ cánh quạt máy lạnh và trầy xước sàn")
                    .claimAmount(1500000.0)
                    .status(DisputeStatus.OPEN)
                    .messages(new ArrayList<>())
                    .attachments(new ArrayList<>())
                    .createdAt(Instant.now())
                    .updatedAt(Instant.now())
                    .build();
            return Optional.of(cd);
        });

        CreateDisputeRequest request = new CreateDisputeRequest(
                DisputeType.PROPERTY_DAMAGE,
                "Hư hỏng máy lạnh và sàn gỗ khi trả phòng",
                "Người thuê làm vỡ cánh quạt máy lạnh và trầy xước sàn",
                1500000.0,
                "Yêu cầu bồi thường 1.5 triệu",
                closureRequest.getRequestId(),
                null
        );

        DisputeDetailResponse response = disputeService.createDispute(contract.getId(), request, landlord.getEmail());

        assertNotNull(response);
        assertEquals(closureRequest.getRequestId(), response.closureRequestId());
        assertEquals("EARLY_TERMINATION", response.closureRequestKind());
        assertEquals("PENDING", response.closureRequestStatus());
        assertEquals("Chủ nhà", response.creatorRole());
        assertEquals(ContractStatus.ACTIVE, contract.getStatus()); // Không tự động chấm dứt hợp đồng
    }

    @Test
    @DisplayName("3. Người ngoài không có trong hợp đồng không được quyền tạo tranh chấp")
    void testOutsiderCannotCreateDispute() {
        when(contractRepository.findById(contract.getId())).thenReturn(Optional.of(contract));
        when(userRepository.findByEmail(outsider.getEmail())).thenReturn(Optional.of(outsider));

        CreateDisputeRequest request = new CreateDisputeRequest(
                DisputeType.RENT,
                "Tranh chấp tiền thuê",
                "Nội dung mô tả",
                null,
                null,
                null,
                null
        );

        AppException ex = assertThrows(AppException.class, () ->
                disputeService.createDispute(contract.getId(), request, outsider.getEmail())
        );
        assertEquals(ErrorCode.UNAUTHORIZED, ex.getErrorCode());
    }

    @Test
    @DisplayName("4. Đối phương gửi phản hồi và đề xuất thương lượng bồi thường (cập nhật trạng thái NEGOTIATING)")
    void testRespondentProposeSettlement() {
        UUID disputeId = UUID.randomUUID();
        ContractDispute dispute = ContractDispute.builder()
                .id(disputeId)
                .contract(contract)
                .creator(landlord)
                .respondent(tenant)
                .disputeType(DisputeType.PROPERTY_DAMAGE)
                .status(DisputeStatus.OPEN)
                .messages(new ArrayList<>())
                .attachments(new ArrayList<>())
                .build();

        when(disputeRepository.findById(disputeId)).thenReturn(Optional.of(dispute));
        when(userRepository.findByEmail(tenant.getEmail())).thenReturn(Optional.of(tenant));

        RespondDisputeRequest request = new RespondDisputeRequest(
                "Em đồng ý hỗ trợ sửa máy lạnh 800k, không đồng ý bồi thường sàn vì đã cũ từ trước",
                DisputeMessageType.PROPOSAL,
                800000.0,
                null
        );

        DisputeDetailResponse response = disputeService.postMessage(contract.getId(), disputeId, request, tenant.getEmail());

        assertEquals(DisputeStatus.NEGOTIATING, dispute.getStatus());
        verify(messageRepository, times(1)).save(any(ContractDisputeMessage.class));
        verify(disputeRepository, times(1)).save(dispute);
    }

    @Test
    @DisplayName("5. Tải lên bằng chứng hình ảnh/video cho hồ sơ tranh chấp")
    void testUploadAttachment() {
        UUID disputeId = UUID.randomUUID();
        ContractDispute dispute = ContractDispute.builder()
                .id(disputeId)
                .contract(contract)
                .creator(tenant)
                .respondent(landlord)
                .status(DisputeStatus.OPEN)
                .build();

        when(disputeRepository.findById(disputeId)).thenReturn(Optional.of(dispute));
        when(userRepository.findByEmail(tenant.getEmail())).thenReturn(Optional.of(tenant));

        MockMultipartFile file = new MockMultipartFile(
                "file", "bien_lai_dien_nuoc.jpg", "image/jpeg", new byte[]{1, 2, 3, 4}
        );

        when(attachmentRepository.save(any(ContractDisputeAttachment.class))).thenAnswer(i -> {
            ContractDisputeAttachment att = i.getArgument(0);
            att.setId(UUID.randomUUID());
            return att;
        });

        DisputeAttachmentResponse response = disputeService.uploadAttachment(
                contract.getId(), disputeId, null, file, tenant.getEmail()
        );

        assertNotNull(response);
        assertEquals("bien_lai_dien_nuoc.jpg", response.fileName());
        assertEquals("image/jpeg", response.fileType());
        verify(attachmentRepository, times(1)).save(any(ContractDisputeAttachment.class));
    }

    @Test
    @DisplayName("6. Yêu cầu BQT SmartRental hỗ trợ hòa giải (Chuyển sang MEDIATION_REQUESTED)")
    void testRequestMediation() {
        UUID disputeId = UUID.randomUUID();
        ContractDispute dispute = ContractDispute.builder()
                .id(disputeId)
                .contract(contract)
                .creator(tenant)
                .respondent(landlord)
                .status(DisputeStatus.NEGOTIATING)
                .messages(new ArrayList<>())
                .attachments(new ArrayList<>())
                .build();

        when(disputeRepository.findById(disputeId)).thenReturn(Optional.of(dispute));
        when(userRepository.findByEmail(tenant.getEmail())).thenReturn(Optional.of(tenant));

        DisputeDetailResponse response = disputeService.requestMediation(
                contract.getId(), disputeId, "Hai bên không tìm được tiếng nói chung sau 3 lần trao đổi", tenant.getEmail()
        );

        assertEquals(DisputeStatus.MEDIATION_REQUESTED, dispute.getStatus());
        verify(messageRepository, times(1)).save(any(ContractDisputeMessage.class));
    }

    @Test
    @DisplayName("7. Quản trị viên tham gia chủ trì hòa giải và lập biên bản hòa giải thành công (RESOLVED)")
    void testAdminMediateSuccess() {
        UUID disputeId = UUID.randomUUID();
        ContractDispute dispute = ContractDispute.builder()
                .id(disputeId)
                .contract(contract)
                .creator(tenant)
                .respondent(landlord)
                .status(DisputeStatus.MEDIATION_REQUESTED)
                .messages(new ArrayList<>())
                .attachments(new ArrayList<>())
                .build();

        when(disputeRepository.findById(disputeId)).thenReturn(Optional.of(dispute));
        when(userRepository.findByEmail(admin.getEmail())).thenReturn(Optional.of(admin));

        MediateDisputeRequest request = new MediateDisputeRequest(
                DisputeStatus.RESOLVED,
                DisputeResolutionType.MEDIATED_SUCCESS,
                "Sau khi xem xét các biên lai và hình ảnh bàn giao, BQT hòa giải thống nhất: Khấu trừ 500k tiền điện nước, chủ nhà hoàn lại 2.5 triệu cọc cho người thuê.",
                "Chủ nhà chuyển khoản 2.500.000đ cho người thuê trong vòng 24h.",
                2500000.0
        );

        DisputeDetailResponse response = disputeService.adminMediate(contract.getId(), disputeId, request, admin.getEmail());

        assertEquals(DisputeStatus.RESOLVED, dispute.getStatus());
        assertEquals(DisputeResolutionType.MEDIATED_SUCCESS, dispute.getResolutionType());
        assertEquals(admin, dispute.getMediator());
        assertEquals(2500000.0, dispute.getSettlementAmount());
        assertNotNull(dispute.getResolvedAt());
        // Hợp đồng gốc và lịch sử không bị xóa
        assertEquals(ContractStatus.ACTIVE, contract.getStatus());
    }

    @Test
    @DisplayName("8. Quản trị viên lập biên bản hòa giải không thành (UNRESOLVED) - Hướng dẫn khởi kiện Tòa án")
    void testAdminMediateUnresolved() {
        UUID disputeId = UUID.randomUUID();
        ContractDispute dispute = ContractDispute.builder()
                .id(disputeId)
                .contract(contract)
                .creator(landlord)
                .respondent(tenant)
                .status(DisputeStatus.IN_MEDIATION)
                .messages(new ArrayList<>())
                .attachments(new ArrayList<>())
                .build();

        when(disputeRepository.findById(disputeId)).thenReturn(Optional.of(dispute));
        when(userRepository.findByEmail(admin.getEmail())).thenReturn(Optional.of(admin));

        MediateDisputeRequest request = new MediateDisputeRequest(
                DisputeStatus.UNRESOLVED,
                DisputeResolutionType.ESCALATED_TO_COURT,
                "Hai bên bất đồng quan điểm lớn về bồi thường thiết bị điện tử. Hòa giải không đạt được thỏa thuận.",
                null,
                null
        );

        DisputeDetailResponse response = disputeService.adminMediate(contract.getId(), disputeId, request, admin.getEmail());

        assertEquals(DisputeStatus.UNRESOLVED, dispute.getStatus());
        assertEquals(DisputeResolutionType.ESCALATED_TO_COURT, dispute.getResolutionType());
        assertNotNull(dispute.getSettlementRecord());
    }

    @Test
    @DisplayName("9. Người khởi tạo chủ động rút đơn khiếu nại (CANCELLED)")
    void testCreatorCancelDispute() {
        UUID disputeId = UUID.randomUUID();
        ContractDispute dispute = ContractDispute.builder()
                .id(disputeId)
                .contract(contract)
                .creator(tenant)
                .respondent(landlord)
                .status(DisputeStatus.OPEN)
                .messages(new ArrayList<>())
                .attachments(new ArrayList<>())
                .build();

        when(disputeRepository.findById(disputeId)).thenReturn(Optional.of(dispute));
        when(userRepository.findByEmail(tenant.getEmail())).thenReturn(Optional.of(tenant));

        DisputeDetailResponse response = disputeService.cancelDispute(
                contract.getId(), disputeId, "Hai bên đã tự nói chuyện và thông cảm cho nhau", tenant.getEmail()
        );

        assertEquals(DisputeStatus.CANCELLED, dispute.getStatus());
        assertEquals(DisputeResolutionType.WITHDRAWN, dispute.getResolutionType());
        verify(disputeRepository, times(1)).save(dispute);
    }
}
