package com.phongtro.backend.entity;

import lombok.Getter;

@Getter
public enum OtpPurpose {
    REGISTER("Đăng ký tài khoản"),
    LOGIN("Đăng nhập hệ thống"), // Retained for existing OTP history; password login no longer uses it.
    CHANGE_PASSWORD("Đổi mật khẩu"),
    FORGOT_PASSWORD("Khôi phục mật khẩu");

    private final String displayName;

    OtpPurpose(String displayName) {
        this.displayName = displayName;
    }
}

