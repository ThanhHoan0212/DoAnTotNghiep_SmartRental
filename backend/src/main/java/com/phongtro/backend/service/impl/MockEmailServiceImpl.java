package com.phongtro.backend.service.impl;

import com.phongtro.backend.entity.OtpPurpose;
import com.phongtro.backend.service.EmailService;
import lombok.extern.slf4j.Slf4j;
import org.springframework.stereotype.Service;

@Slf4j
@Service
public class MockEmailServiceImpl implements EmailService {

    @Override
    public void sendOtpEmail(String toEmail, String otpCode, OtpPurpose purpose) {
        log.info("==================================================================");
        log.info("[MOCK EMAIL] Gửi OTP [{}] tới: {} -> Mã OTP: {}", purpose, toEmail, otpCode);
        log.info("==================================================================");
    }

    @Override
    public void sendPasswordResetEmail(String toEmail, String token) {
        sendOtpEmail(toEmail, token, OtpPurpose.FORGOT_PASSWORD);
    }

    @Override
    public void sendWelcomeEmail(String toEmail, String fullName) {
        log.info("[MOCK EMAIL] Chào mừng người dùng mới: {} ({}) đến với hệ thống Smart Rental", fullName, toEmail);
    }
}
