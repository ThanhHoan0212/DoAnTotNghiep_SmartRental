package com.phongtro.backend.dto.response;

import com.phongtro.backend.entity.ContractStatus;
import io.swagger.v3.oas.annotations.media.Schema;
import lombok.AllArgsConstructor;
import lombok.Builder;
import lombok.Data;
import lombok.NoArgsConstructor;

import java.time.Instant;
import java.time.LocalDate;
import java.util.UUID;

@Data
@Builder
@NoArgsConstructor
@AllArgsConstructor
@Schema(description = "Thông tin chi tiết hợp đồng thuê phòng")
public class ContractResponse {

    private java.util.List<com.phongtro.backend.entity.ContractClosure> closureRequests;
    private LocalDate agreedEndDate;
    private Instant terminatedAt;
    private String requestCode;
    private java.time.Instant depositDeadline;
    private java.time.Instant depositPaidAt;
    private String paymentReference;
    private java.time.Instant formalizedAt;
    private java.time.Instant tenantSignedAt;
    private java.time.Instant landlordSignedAt;
    private java.time.Instant activatedAt;
    private java.time.Instant signatureDeadline;
    private Integer paymentDueDay;
    private String documentHash;
    private Boolean tenantSignatureSandbox;
    private Boolean landlordSignatureSandbox;

    private String documentContent;
    private String tenantSignature;
    private String landlordSignature;
    private String tenantSignTxnId;
    private String landlordSignTxnId;
    private String tenantCertSerial;
    private String landlordCertSerial;


    @Schema(description = "ID hợp đồng")
    private UUID id;

    @Schema(description = "Mã số hợp đồng", example = "HD-202609-001")
    private String contractCode;

    // Room info
    @Schema(description = "ID phòng trọ")
    private UUID roomId;

    @Schema(description = "Tiêu đề phòng trọ", example = "Phòng trọ cao cấp Bình Thạnh")
    private String roomTitle;

    @Schema(description = "Địa chỉ phòng", example = "123 Điện Biên Phủ")
    private String roomAddress;

    @Schema(description = "Quận / Huyện", example = "Bình Thạnh")
    private String roomDistrict;

    @Schema(description = "Ảnh đại diện phòng trọ")
    private String primaryImageUrl;

    @Schema(description = "Diện tích phòng (m2)", example = "25.0")
    private Double roomArea;

    @Schema(description = "Phường / Xã", example = "Phường 25")
    private String roomWard;

    @Schema(description = "Tỉnh / Thành phố", example = "Hồ Chí Minh")
    private String roomCity;

    @Schema(description = "Danh sách tiện ích phòng trọ bàn giao")
    private java.util.List<String> roomAmenities;

    // Tenant info
    @Schema(description = "ID người thuê")
    private UUID tenantId;

    @Schema(description = "Họ tên người thuê")
    private String tenantName;

    @Schema(description = "Email người thuê")
    private String tenantEmail;

    @Schema(description = "Số điện thoại người thuê")
    private String tenantPhone;

    @Schema(description = "Số CCCD/Hộ chiếu người thuê")
    private String tenantIdCardNumber;

    @Schema(description = "Nơi thường trú/Địa chỉ người thuê")
    private String tenantIdCardAddress;

    @Schema(description = "Ngày cấp CCCD người thuê")
    private String tenantIdCardIssueDate;

    // Landlord info
    @Schema(description = "ID chủ nhà")
    private UUID landlordId;

    @Schema(description = "Họ tên chủ nhà")
    private String landlordName;

    @Schema(description = "Email chủ nhà")
    private String landlordEmail;

    @Schema(description = "Số điện thoại chủ nhà")
    private String landlordPhone;

    @Schema(description = "Số CCCD/Hộ chiếu chủ nhà")
    private String landlordIdCardNumber;

    @Schema(description = "Nơi thường trú/Địa chỉ chủ nhà")
    private String landlordIdCardAddress;

    @Schema(description = "Ngày cấp CCCD chủ nhà")
    private String landlordIdCardIssueDate;

    // Terms and prices
    @Schema(description = "Ngày bắt đầu thuê", example = "2026-10-01")
    private LocalDate startDate;

    @Schema(description = "Ngày kết thúc thuê", example = "2027-04-01")
    private LocalDate endDate;

    @Schema(description = "Tiền thuê hàng tháng (VNĐ)", example = "3500000")
    private Double monthlyRent;

    @Schema(description = "Tiền đặt cọc (VNĐ)", example = "3500000")
    private Double depositAmount;

    @Schema(description = "Trạng thái hợp đồng: PENDING, AWAITING_DEPOSIT, AWAITING_SIGNATURES, ACTIVE, REJECTED, EXPIRED, TERMINATED, CANCELLED")
    private ContractStatus status;

    @Schema(description = "Điều khoản / Thỏa thuận / Lời nhắn")
    private String terms;

    @Schema(description = "Lý do hủy hoặc từ chối")
    private String cancellationReason;

    @Schema(description = "Thời điểm tạo hợp đồng")
    private Instant createdAt;

    @Schema(description = "Thời điểm cập nhật gần nhất")
    private Instant updatedAt;
}
