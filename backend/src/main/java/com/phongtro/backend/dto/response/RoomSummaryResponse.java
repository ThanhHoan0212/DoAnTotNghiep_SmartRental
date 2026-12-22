package com.phongtro.backend.dto.response;

import com.fasterxml.jackson.annotation.JsonInclude;
import com.phongtro.backend.entity.RoomStatus;
import io.swagger.v3.oas.annotations.media.Schema;
import lombok.AllArgsConstructor;
import lombok.Builder;
import lombok.Data;
import lombok.NoArgsConstructor;

import java.time.Instant;
import java.util.UUID;

@Data
@Builder
@NoArgsConstructor
@AllArgsConstructor
@Schema(description = "Thông tin tóm tắt phòng trọ (phục vụ hiển thị danh sách dạng card)")
public class RoomSummaryResponse {

    @Schema(description = "ID phòng trọ")
    private UUID id;

    @Schema(description = "Tiêu đề tin đăng")
    private String title;

    @Schema(description = "Giá thuê hàng tháng (VNĐ)")
    private Double price;

    @Schema(description = "Diện tích phòng (m2)")
    private Double area;

    @Schema(description = "Địa chỉ số nhà, tên đường")
    private String address;

    @Schema(description = "Phường / Xã")
    private String ward;

    @Schema(description = "Quận / Huyện")
    private String district;

    @Schema(description = "Tỉnh / Thành phố")
    private String city;

    @Schema(description = "Tọa độ vĩ độ")
    private Double latitude;

    @Schema(description = "Tọa độ kinh độ")
    private Double longitude;

    @Schema(description = "URL ảnh đại diện chính của phòng")
    private String primaryImageUrl;

    @Schema(description = "Trạng thái tin đăng")
    private RoomStatus status;

    @JsonInclude(JsonInclude.Include.NON_NULL)
    @Schema(description = "Thời gian thuê theo hợp đồng đang hiệu lực, chỉ dành cho quản trị viên")
    private RoomRentalPeriod rentalPeriod;

    @Schema(description = "Số lượt xem")
    private Long viewCount;

    @Schema(description = "Thời gian đăng tin")
    private Instant createdAt;
}
