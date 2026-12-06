package com.phongtro.backend.dto.request;

import com.phongtro.backend.entity.RoomStatus;
import io.swagger.v3.oas.annotations.media.Schema;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;
import jakarta.validation.constraints.PositiveOrZero;
import lombok.AllArgsConstructor;
import lombok.Builder;
import lombok.Data;
import lombok.NoArgsConstructor;

@Data
@Builder
@NoArgsConstructor
@AllArgsConstructor
@Schema(description = "Yêu cầu thay đổi trạng thái tin đăng (Admin duyệt / từ chối / ẩn)")
public class UpdateRoomStatusRequest {

    @NotNull(message = "Trạng thái không được để trống")
    @Schema(description = "Trạng thái mới (APPROVED, REJECTED, HIDDEN)", example = "APPROVED")
    private RoomStatus status;

    @NotBlank(message = "Vui lòng nhập lý do kiểm duyệt")
    @Size(min = 5, max = 2000, message = "Lý do phải dài từ 5 đến 2000 ký tự")
    private String reason;

    @NotNull(message = "Thiếu phiên bản tin đăng, vui lòng tải lại")
    @PositiveOrZero
    private Long version;
}
