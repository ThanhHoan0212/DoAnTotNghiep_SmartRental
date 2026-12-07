package com.phongtro.backend.service.impl;

import com.phongtro.backend.entity.OtpPurpose;
import com.phongtro.backend.exception.AppException;
import com.phongtro.backend.exception.ErrorCode;
import com.phongtro.backend.service.EmailService;
import jakarta.mail.internet.MimeMessage;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.context.annotation.Primary;
import org.springframework.mail.javamail.JavaMailSender;
import org.springframework.mail.javamail.MimeMessageHelper;
import org.springframework.stereotype.Service;

import java.nio.charset.StandardCharsets;

@Slf4j
@Service
@Primary
@RequiredArgsConstructor
public class SmtpEmailServiceImpl implements EmailService {

    private final JavaMailSender mailSender;

    @Value("${spring.mail.username:}")
    private String mailUsername;

    @Value("${spring.mail.password:}")
    private String mailPassword;

    @Override
    public void sendOtpEmail(String toEmail, String otpCode, OtpPurpose purpose) {
        if (mailUsername == null || mailUsername.isBlank() || mailPassword == null || mailPassword.isBlank()) {
            log.error("Chưa cấu hình MAIL_USERNAME / MAIL_PASSWORD trong backend/.env để gửi OTP tới {}", toEmail);
            throw new AppException(
                    ErrorCode.EMAIL_SEND_FAILED,
                    "Hệ thống chưa được cấu hình Gmail SMTP (MAIL_USERNAME và MAIL_PASSWORD trong backend/.env). Vui lòng cấu hình Gmail App Password để gửi mã OTP."
            );
        }

        String subject = "[SmartRental] Mã OTP xác thực " + purpose.getDisplayName().toLowerCase() + ": " + otpCode;
        String htmlBody = buildOtpHtml(otpCode, purpose);

        try {
            MimeMessage mimeMessage = mailSender.createMimeMessage();
            MimeMessageHelper helper = new MimeMessageHelper(mimeMessage, true, StandardCharsets.UTF_8.name());
            helper.setFrom(mailUsername, "SmartRental");
            helper.setTo(toEmail);
            helper.setSubject(subject);
            helper.setText(htmlBody, true);
            mailSender.send(mimeMessage);
            log.info("Đã gửi email OTP [{}] thành công tới [{}]", purpose, toEmail);
        } catch (Exception ex) {
            log.error("Lỗi gửi email OTP tới [{}]: {}", toEmail, ex.getMessage(), ex);
            throw new AppException(
                    ErrorCode.EMAIL_SEND_FAILED,
                    "Không thể gửi mã OTP tới Gmail " + toEmail + ". Vui lòng kiểm tra cấu hình MAIL_USERNAME / MAIL_PASSWORD (App Password 16 ký tự) trong backend/.env."
            );
        }
    }

    @Override
    public void sendPasswordResetEmail(String toEmail, String token) {
        sendOtpEmail(toEmail, token, OtpPurpose.FORGOT_PASSWORD);
    }

    @Override
    public void sendWelcomeEmail(String toEmail, String fullName) {
        if (mailUsername == null || mailUsername.isBlank() || mailPassword == null || mailPassword.isBlank()) {
            log.info("[Welcome Email skipped - SMTP not configured] User: {} ({})", fullName, toEmail);
            return;
        }
        try {
            MimeMessage mimeMessage = mailSender.createMimeMessage();
            MimeMessageHelper helper = new MimeMessageHelper(mimeMessage, true, StandardCharsets.UTF_8.name());
            helper.setFrom(mailUsername, "SmartRental");
            helper.setTo(toEmail);
            helper.setSubject("[SmartRental] Chào mừng " + fullName + " đến với SmartRental");
            helper.setText(
                    "<div style='font-family:Arial,sans-serif;max-width:560px;margin:0 auto;padding:24px;border:1px solid #e2e8f0;border-radius:12px;'>"
                            + "<h2 style='color:#167c5a;margin-top:0;'>Chào mừng đến với SmartRental!</h2>"
                            + "<p>Xin chào <strong>" + escapeHtml(fullName) + "</strong>,</p>"
                            + "<p>Tài khoản của bạn đã được đăng ký và xác thực email thành công trên hệ thống quản lý & tìm kiếm phòng trọ thông minh SmartRental.</p>"
                            + "<p style='color:#64748b;font-size:13px;margin-top:24px;'>Trân trọng,<br/>Đội ngũ SmartRental</p>"
                            + "</div>",
                    true
            );
            mailSender.send(mimeMessage);
        } catch (Exception ex) {
            log.warn("Không thể gửi welcome email tới [{}]: {}", toEmail, ex.getMessage());
        }
    }

    private String buildOtpHtml(String otpCode, OtpPurpose purpose) {
        return "<div style='font-family:Arial,Helvetica,sans-serif;max-width:560px;margin:0 auto;padding:28px;border:1px solid #e2e8f0;border-radius:14px;background:#ffffff;'>"
                + "<div style='text-align:center;margin-bottom:20px;'>"
                + "<span style='display:inline-block;background:#167c5a;color:#ffffff;font-weight:700;padding:6px 14px;border-radius:20px;font-size:13px;'>SMARTRENTAL BẢO MẬT</span>"
                + "</div>"
                + "<h2 style='color:#0f172a;text-align:center;margin:0 0 12px;'>Mã xác thực OTP - " + purpose.getDisplayName() + "</h2>"
                + "<p style='color:#334155;font-size:14px;line-height:1.6;'>Bạn vừa yêu cầu thực hiện thao tác <strong>" + purpose.getDisplayName() + "</strong> trên hệ thống <strong>SmartRental</strong>. Vui lòng nhập mã OTP gồm 6 chữ số dưới đây để xác nhận:</p>"
                + "<div style='margin:24px 0;padding:18px;background:#f0fdf4;border:2px dashed #16a34a;border-radius:12px;text-align:center;'>"
                + "<span style='font-size:34px;font-weight:800;letter-spacing:10px;color:#166534;font-family:monospace;'>" + otpCode + "</span>"
                + "</div>"
                + "<p style='color:#475569;font-size:13px;line-height:1.6;'>"
                + "• Mã OTP có hiệu lực trong vòng <strong>5 phút</strong> và chỉ sử dụng <strong>1 lần duy nhất</strong>.<br/>"
                + "• Tuyệt đối không chia sẻ mã này cho bất kỳ ai.<br/>"
                + "• Nếu bạn không thực hiện yêu cầu này, vui lòng bỏ qua email và kiểm tra bảo mật tài khoản."
                + "</p>"
                + "<hr style='border:none;border-top:1px solid #e2e8f0;margin:20px 0;'/>"
                + "<p style='color:#94a3b8;font-size:12px;text-align:center;margin:0;'>Email được gửi tự động từ hệ thống SmartRental.</p>"
                + "</div>";
    }

    private String escapeHtml(String input) {
        if (input == null) return "";
        return input.replace("&", "&amp;").replace("<", "&lt;").replace(">", "&gt;");
    }
}

