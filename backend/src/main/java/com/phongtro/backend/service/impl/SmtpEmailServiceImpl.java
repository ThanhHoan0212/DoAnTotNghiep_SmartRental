package com.phongtro.backend.service.impl;

import com.phongtro.backend.entity.OtpPurpose;
import com.phongtro.backend.exception.AppException;
import com.phongtro.backend.exception.ErrorCode;
import com.phongtro.backend.service.EmailService;
import jakarta.mail.internet.MimeMessage;
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.context.annotation.Primary;
import org.springframework.http.MediaType;
import org.springframework.http.client.SimpleClientHttpRequestFactory;
import org.springframework.mail.javamail.JavaMailSender;
import org.springframework.mail.javamail.MimeMessageHelper;
import org.springframework.stereotype.Service;
import org.springframework.web.client.RestClient;
import org.springframework.web.client.RestClientResponseException;

import java.nio.charset.StandardCharsets;
import java.util.List;
import java.util.Locale;
import java.util.Map;

@Slf4j
@Service
@Primary
public class SmtpEmailServiceImpl implements EmailService {

    private final JavaMailSender mailSender;
    private final RestClient brevoClient;
    private final GmailApiClient gmailApiClient;
    @Value("${app.email.provider:smtp}")
    private String provider;
    @Value("${BREVO_API_KEY:}")
    private String brevoApiKey;
    @Value("${BREVO_SENDER_EMAIL:}")
    private String brevoSenderEmail;

    @Value("${spring.mail.username:}")
    private String mailUsername;

    @Value("${spring.mail.password:}")
    private String mailPassword;

    public SmtpEmailServiceImpl(JavaMailSender mailSender, RestClient.Builder restClientBuilder, GmailApiClient gmailApiClient) {
        this.mailSender = mailSender;
        this.gmailApiClient = gmailApiClient;
        SimpleClientHttpRequestFactory requestFactory = new SimpleClientHttpRequestFactory();
        requestFactory.setConnectTimeout(5_000);
        requestFactory.setReadTimeout(10_000);
        this.brevoClient = restClientBuilder.baseUrl("https://api.brevo.com")
                .requestFactory(requestFactory)
                .build();
    }

    @Override
    public void sendOtpEmail(String toEmail, String otpCode, OtpPurpose purpose) {
        if (!isConfigured()) {
            log.warn("Email delivery is not configured for provider {}", provider);
            throw new AppException(
                    ErrorCode.EMAIL_SEND_FAILED,
                    "Hệ thống chưa cấu hình dịch vụ gửi mã OTP. Vui lòng liên hệ quản trị viên."
            );
        }

        try {
            String subject = "[SmartRental] Mã OTP xác thực " + purpose.getDisplayName().toLowerCase(Locale.ROOT);
            sendHtmlEmail(toEmail, subject, buildOtpHtml(otpCode, purpose));
        } catch (Exception ex) {
            logDeliveryFailure("OTP", ex);
            throw new AppException(
                    ErrorCode.EMAIL_SEND_FAILED,
                    "Chưa gửi được mã OTP. Vui lòng thử lại sau hoặc liên hệ quản trị viên."
            );
        }
    }

    @Override
    public void sendPasswordResetEmail(String toEmail, String token) {
        sendOtpEmail(toEmail, token, OtpPurpose.FORGOT_PASSWORD);
    }

    @Override
    public void sendWelcomeEmail(String toEmail, String fullName) {
        if (!isConfigured()) {
            return;
        }
        try {
            sendHtmlEmail(toEmail, "[SmartRental] Chào mừng " + fullName + " đến với SmartRental",
                    "<div style='font-family:Arial,sans-serif;max-width:560px;margin:0 auto;padding:24px;border:1px solid #e2e8f0;border-radius:12px;'>"
                            + "<h2 style='color:#167c5a;margin-top:0;'>Chào mừng đến với SmartRental!</h2>"
                            + "<p>Xin chào <strong>" + escapeHtml(fullName) + "</strong>,</p>"
                            + "<p>Tài khoản của bạn đã được đăng ký và xác thực email thành công trên hệ thống quản lý & tìm kiếm phòng trọ thông minh SmartRental.</p>"
                            + "<p style='color:#64748b;font-size:13px;margin-top:24px;'>Trân trọng,<br/>Đội ngũ SmartRental</p>"
                            + "</div>"
            );
        } catch (Exception ex) {
            logDeliveryFailure("welcome email", ex);
        }
    }

    private boolean isConfigured() {
        return switch (provider) {
            case "brevo" -> !brevoApiKey.isBlank() && !brevoSenderEmail.isBlank();
            case "gmail-api" -> gmailApiClient.isConfigured();
            case "smtp" -> !mailUsername.isBlank() && !mailPassword.isBlank();
            default -> false;
        };
    }

    private void sendHtmlEmail(String toEmail, String subject, String htmlBody) throws Exception {
        if ("brevo".equals(provider)) {
            var response = brevoClient.post()
                    .uri("/v3/smtp/email")
                    .header("api-key", brevoApiKey.strip())
                    .contentType(MediaType.APPLICATION_JSON)
                    .body(Map.of(
                            "sender", Map.of("name", "SmartRental", "email", brevoSenderEmail.strip()),
                            "to", List.of(Map.of("email", toEmail)),
                            "subject", subject,
                            "htmlContent", htmlBody
                    ))
                    .retrieve()
                    .toBodilessEntity();
            if (response.getStatusCode().value() != 201) {
                throw new IllegalStateException("Brevo did not confirm email creation");
            }
            return;
        }

        MimeMessage mimeMessage = mailSender.createMimeMessage();
        MimeMessageHelper helper = new MimeMessageHelper(mimeMessage, true, StandardCharsets.UTF_8.name());
        boolean useGmailApi = "gmail-api".equals(provider);
        helper.setFrom(useGmailApi ? gmailApiClient.senderEmail() : mailUsername, "SmartRental");
        helper.setTo(toEmail);
        helper.setSubject(subject);
        helper.setText(htmlBody, true);
        if (useGmailApi) {
            gmailApiClient.send(mimeMessage);
        } else {
            mailSender.send(mimeMessage);
        }
    }

    private void logDeliveryFailure(String type, Exception ex) {
        String reason = ex instanceof RestClientResponseException responseException
                ? "HTTP " + responseException.getStatusCode().value()
                : ex.getClass().getSimpleName();
        log.warn("Delivery failed for {} via {} ({})", type, provider, reason);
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

