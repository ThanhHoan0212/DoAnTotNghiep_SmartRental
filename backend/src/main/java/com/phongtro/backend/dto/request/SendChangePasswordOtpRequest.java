package com.phongtro.backend.dto.request;

import io.swagger.v3.oas.annotations.media.Schema;
import jakarta.validation.constraints.NotBlank;
import lombok.AllArgsConstructor;
import lombok.Builder;
import lombok.Data;
import lombok.NoArgsConstructor;

@Data
@Builder
@NoArgsConstructor
@AllArgsConstructor
@Schema(description = "Yêu cầu gửi mã OTP xác thực đổi mật khẩu về Gmail")
public class SendChangePasswordOtpRequest {

    @NotBlank(message = "Mật khẩu hiện tại không được để trống")
    private String oldPassword;
}

