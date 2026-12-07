package com.phongtro.backend.service;

import com.phongtro.backend.entity.OtpPurpose;

public interface AuthOtpService {

    void sendOtp(String email, OtpPurpose purpose);

    void verifyAndConsumeOtp(String email, OtpPurpose purpose, String otpCode);
}

