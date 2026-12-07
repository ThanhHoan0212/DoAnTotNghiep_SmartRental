package com.phongtro.backend.service.impl;

import com.phongtro.backend.entity.AuthOtpCode;
import com.phongtro.backend.entity.OtpPurpose;
import com.phongtro.backend.exception.AppException;
import com.phongtro.backend.exception.ErrorCode;
import com.phongtro.backend.repository.AuthOtpCodeRepository;
import com.phongtro.backend.service.AuthOtpService;
import com.phongtro.backend.service.EmailService;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.security.SecureRandom;
import java.time.Duration;
import java.time.Instant;
import java.util.Optional;

@Slf4j
@Service
@RequiredArgsConstructor
public class AuthOtpServiceImpl implements AuthOtpService {

    private static final Duration OTP_TTL = Duration.ofMinutes(5);
    private static final Duration RESEND_COOLDOWN = Duration.ofSeconds(30);
    private static final int MAX_ATTEMPTS = 5;
    private static final SecureRandom SECURE_RANDOM = new SecureRandom();

    private final AuthOtpCodeRepository otpRepository;
    private final PasswordEncoder passwordEncoder;
    private final EmailService emailService;

    @Override
    @Transactional
    public void sendOtp(String email, OtpPurpose purpose) {
        String normalizedEmail = email.trim().toLowerCase();
        Instant now = Instant.now();

        // Chống gửi spam liên tục trong 30 giây
        Optional<AuthOtpCode> latest = otpRepository.findFirstByEmailAndPurposeOrderByCreatedAtDesc(normalizedEmail, purpose);
        if (latest.isPresent() && !latest.get().isUsed()
                && latest.get().getCreatedAt().plus(RESEND_COOLDOWN).isAfter(now)) {
            throw new AppException(ErrorCode.OTP_RATE_LIMITED);
        }

        // Vô hiệu hóa các OTP cũ chưa dùng cùng mục đích
        otpRepository.invalidateActiveOtps(normalizedEmail, purpose);

        String rawOtp = String.format("%06d", SECURE_RANDOM.nextInt(1_000_000));
        AuthOtpCode otpEntity = AuthOtpCode.builder()
                .email(normalizedEmail)
                .purpose(purpose)
                .codeHash(passwordEncoder.encode(rawOtp))
                .expiresAt(now.plus(OTP_TTL))
                .used(false)
                .attempts(0)
                .createdAt(now)
                .build();
        otpRepository.save(otpEntity);

        // Gửi email OTP qua Gmail SMTP (nếu lỗi sẽ rollback transaction để không lưu OTP rác)
        emailService.sendOtpEmail(normalizedEmail, rawOtp, purpose);
        log.info("Đã tạo và gửi OTP [{}] tới email [{}]", purpose, normalizedEmail);
    }

    @Override
    @Transactional(noRollbackFor = AppException.class)
    public void verifyAndConsumeOtp(String email, OtpPurpose purpose, String otpCode) {
        if (otpCode == null || otpCode.isBlank()) {
            throw new AppException(ErrorCode.OTP_INVALID, "Vui lòng nhập mã OTP gồm 6 chữ số đã gửi về Gmail");
        }
        String normalizedEmail = email.trim().toLowerCase();
        String trimmedCode = otpCode.trim();

        AuthOtpCode otpEntity = otpRepository
                .findFirstByEmailAndPurposeAndUsedFalseOrderByCreatedAtDesc(normalizedEmail, purpose)
                .orElseThrow(() -> new AppException(ErrorCode.OTP_EXPIRED, "Chưa có mã OTP hợp lệ hoặc mã đã hết hạn. Vui lòng yêu cầu gửi mã OTP mới."));

        if (Instant.now().isAfter(otpEntity.getExpiresAt()) || otpEntity.getAttempts() >= MAX_ATTEMPTS) {
            otpEntity.setUsed(true);
            otpRepository.save(otpEntity);
            throw new AppException(ErrorCode.OTP_EXPIRED);
        }

        if (!passwordEncoder.matches(trimmedCode, otpEntity.getCodeHash())) {
            int nextAttempts = otpEntity.getAttempts() + 1;
            otpEntity.setAttempts(nextAttempts);
            if (nextAttempts >= MAX_ATTEMPTS) {
                otpEntity.setUsed(true);
            }
            otpRepository.save(otpEntity);
            int remaining = Math.max(0, MAX_ATTEMPTS - nextAttempts);
            throw new AppException(
                    ErrorCode.OTP_INVALID,
                    remaining > 0
                            ? "Mã OTP không chính xác (còn " + remaining + " lần thử)"
                            : "Bạn đã nhập sai OTP quá 5 lần. Vui lòng yêu cầu mã OTP mới."
            );
        }

        otpEntity.setUsed(true);
        otpRepository.save(otpEntity);
    }
}

