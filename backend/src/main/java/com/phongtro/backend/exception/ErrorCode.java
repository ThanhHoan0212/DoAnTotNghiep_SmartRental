package com.phongtro.backend.exception;

import lombok.Getter;
import org.springframework.http.HttpStatus;

@Getter
public enum ErrorCode {

    // Common errors
    UNCATEGORIZED_EXCEPTION("SYS_001", "Lỗi hệ thống không xác định", HttpStatus.INTERNAL_SERVER_ERROR),
    INVALID_KEY("SYS_002", "Khóa tham số không hợp lệ", HttpStatus.BAD_REQUEST),
    VALIDATION_FAILED("VAL_001", "Dữ liệu đầu vào không hợp lệ", HttpStatus.BAD_REQUEST),
    RESOURCE_NOT_FOUND("RES_001", "Không tìm thấy tài nguyên yêu cầu", HttpStatus.NOT_FOUND),
    AI_UNAVAILABLE("AI_001", "Dịch vụ AI tạm thời không khả dụng. Vui lòng thử lại sau.", HttpStatus.SERVICE_UNAVAILABLE),
    SMARTCA_UNAVAILABLE("SIGN_001", "Chưa kết nối được dịch vụ ký số SmartCA.", HttpStatus.SERVICE_UNAVAILABLE),
    SMARTCA_REVOCATION_UNAVAILABLE("SIGN_002", "Chưa xác minh được trạng thái thu hồi của chứng thư qua VNPT SmartCA. Vui lòng thử lại sau hoặc liên hệ hỗ trợ.", HttpStatus.SERVICE_UNAVAILABLE),

    // Authentication & Authorization errors
    UNAUTHENTICATED("AUTH_001", "Yêu cầu đăng nhập để thực hiện thao tác này", HttpStatus.UNAUTHORIZED),
    UNAUTHORIZED("AUTH_002", "Bạn không có quyền truy cập vào tài nguyên này", HttpStatus.FORBIDDEN),
    BAD_CREDENTIALS("AUTH_003", "Email hoặc mật khẩu không chính xác", HttpStatus.UNAUTHORIZED),
    TOKEN_EXPIRED("AUTH_004", "Phiên đăng nhập đã hết hạn", HttpStatus.UNAUTHORIZED),
    TOKEN_INVALID("AUTH_005", "Token xác thực không hợp lệ", HttpStatus.UNAUTHORIZED),
    REFRESH_TOKEN_EXPIRED("AUTH_006", "Refresh token đã hết hạn, vui lòng đăng nhập lại", HttpStatus.UNAUTHORIZED),
    REFRESH_TOKEN_NOT_FOUND("AUTH_007", "Refresh token không tồn tại trong hệ thống", HttpStatus.NOT_FOUND),
    REFRESH_TOKEN_REVOKED("AUTH_008", "Refresh token đã bị thu hồi", HttpStatus.UNAUTHORIZED),

    // User errors
    USER_NOT_FOUND("USER_001", "Không tìm thấy người dùng", HttpStatus.NOT_FOUND),
    USER_ALREADY_EXISTS("USER_002", "Email này đã được đăng ký trong hệ thống", HttpStatus.CONFLICT),
    PHONE_ALREADY_EXISTS("USER_003", "Số điện thoại này đã được đăng ký", HttpStatus.CONFLICT),
    USER_INACTIVE("USER_004", "Tài khoản của bạn chưa được kích hoạt", HttpStatus.FORBIDDEN),
    USER_BANNED("USER_005", "Tài khoản của bạn đã bị khóa do vi phạm chính sách", HttpStatus.FORBIDDEN),
    OLD_PASSWORD_INCORRECT("USER_006", "Mật khẩu cũ không chính xác", HttpStatus.BAD_REQUEST),
    PASSWORD_RESET_TOKEN_INVALID("USER_007", "Mã xác thực đặt lại mật khẩu không hợp lệ hoặc đã hết hạn", HttpStatus.BAD_REQUEST),
    OTP_INVALID("AUTH_009", "Mã OTP không chính xác", HttpStatus.BAD_REQUEST),
    OTP_EXPIRED("AUTH_010", "Mã OTP đã hết hạn hoặc vượt quá số lần thử, vui lòng yêu cầu mã mới", HttpStatus.BAD_REQUEST),
    OTP_RATE_LIMITED("AUTH_011", "Vui lòng đợi 30 giây trước khi yêu cầu gửi lại mã OTP", HttpStatus.TOO_MANY_REQUESTS),
    EMAIL_SEND_FAILED("SYS_003", "Không thể gửi email OTP. Vui lòng kiểm tra cấu hình Gmail SMTP", HttpStatus.INTERNAL_SERVER_ERROR),

    // Business & Contract errors
    OPERATION_NOT_ALLOWED("BIZ_001", "Thao tác không được phép thực hiện", HttpStatus.BAD_REQUEST),
    RENTAL_REQUEST_OPEN("CON_002", "Phòng này đã có yêu cầu của bạn đang xử lý", HttpStatus.CONFLICT),
    RENTAL_REQUEST_LIMIT("CON_003", "Mỗi tài khoản chỉ được gửi một yêu cầu cho cùng phòng trong 24 giờ", HttpStatus.TOO_MANY_REQUESTS),
    CONTRACT_NOT_FOUND("CON_001", "Không tìm thấy thông tin hợp đồng yêu cầu", HttpStatus.NOT_FOUND),

    // eKYC errors
    EKYC_VERIFICATION_FAILED("EKYC_001", "Xác thực danh tính eKYC không thành công", HttpStatus.BAD_REQUEST),
    EKYC_PROVIDER_UNAVAILABLE("EKYC_003", "Dịch vụ xác thực VNPT eKYC tạm thời chưa khả dụng. Vui lòng thử lại sau hoặc liên hệ hỗ trợ.", HttpStatus.SERVICE_UNAVAILABLE),
    EKYC_REQUIRED("EKYC_002", "Tài khoản cần hoàn tất xác thực danh tính điện tử (eKYC) để thực hiện thao tác này", HttpStatus.FORBIDDEN);

    private final String code;
    private final String message;
    private final HttpStatus httpStatus;

    ErrorCode(String code, String message, HttpStatus httpStatus) {
        this.code = code;
        this.message = message;
        this.httpStatus = httpStatus;
    }
}
