package com.phongtro.backend.service;

import com.phongtro.backend.entity.OtpPurpose;

public interface EmailService {

    void sendOtpEmail(String toEmail, String otpCode, OtpPurpose purpose);

    void sendPasswordResetEmail(String toEmail, String token);

    void sendWelcomeEmail(String toEmail, String fullName);
}
