# Sự cố HTTPS gateway SmartCA UAT

Kiểm tra lại ngày 08/12/2026 trên máy chạy SmartRental, bằng Java 21 và giữ nguyên xác minh TLS/hostname.

## Kết quả

- Endpoint UAT trong tài liệu chính thức: `https://rmgateway.vnptit.vn/sca/sp769`.
- DNS hiện trả IPv4 `14.225.24.79`; không nhận được bản ghi AAAA trong lần kiểm tra này.
- Java kết nối gateway UAT thất bại trước khi gửi dữ liệu SP/người ký:

```text
SSLHandshakeException: PKIX path validation failed
CertPathValidatorException: validity check failed
CertificateExpiredException: NotAfter: Mon Dec 07 17:36:51 ICT 2026
```

- Kiểm tra đối chứng cùng Java tới `https://doitac-smartca.vnpt.vn/`: HTTPS hợp lệ, HTTP 200.
- Chưa tìm được endpoint UAT thay thế được xác nhận qua các tài liệu VNPT đã kiểm tra. Không đổi tài khoản Demo sang gateway production.
- CA ký số `VNPT SMARTCA 2027` đã cấu hình riêng cho local UAT, còn hạn tới 11/05/2031. CA ký số không thay thế việc gia hạn chứng thư HTTPS đang lỗi của gateway.

Nguồn endpoint: [Tài liệu tích hợp VNPT SmartCA, trang 5](https://doitac-smartca.vnpt.vn/help/document/Tai_lieu_tich_hop_smartca_v4.1.pdf#page=5), [API specification, trang 5](https://smartca.vnpt.vn/cms_img/upload/20240524141119VNPT.IT_SmartCA_SP_QD769_API_specification_document_v2.0.pdf#page=5).

## Việc cần VNPT thực hiện

VNPT cần kiểm tra chứng thư đã hết hạn trong chuỗi TLS của gateway, cài chuỗi/chứng thư hợp lệ và cập nhật cấu hình HTTPS trên thành phần phục vụ cổng 443. Nếu đã có gateway UAT mới, cần cung cấp URL chính thức tương ứng với bộ thông tin tích hợp UAT.

Đây là thao tác trên hạ tầng VNPT. Dự án SmartRental không có khóa riêng TLS hoặc quyền quản trị gateway để tự gia hạn chứng thư đó. Cập nhật CA ký số trong dự án không xử lý lỗi này.

## Nội dung gửi bộ phận kỹ thuật

**Tiêu đề:** SmartCA UAT: gateway HTTPS báo CertificateExpiredException từ 07/12/2026

Kính gửi bộ phận kỹ thuật VNPT SmartCA,

Hệ thống SmartRental đang tích hợp ký số thử nghiệm với endpoint `https://rmgateway.vnptit.vn/sca/sp769`. Ngày 08/12/2026, kết nối HTTPS bằng Java 21 thất bại với:

```text
CertificateExpiredException: NotAfter: Mon Dec 07 17:36:51 ICT 2026
```

DNS gateway phân giải tới `14.225.24.79`. Kiểm tra HTTPS tới cổng đối tác `https://doitac-smartca.vnpt.vn/` bằng cùng Java runtime vẫn thành công. Thông tin tài khoản và chứng thư Demo đã được kiểm tra qua Test API trên cổng đối tác.

Nhờ anh/chị kiểm tra, cập nhật chứng thư/chuỗi TLS hợp lệ cho gateway UAT hoặc cung cấp endpoint UAT mới chính thức. Backend hiện giữ nguyên xác minh HTTPS. Chúng tôi không gửi mật khẩu SP hoặc dữ liệu định danh kèm nội dung báo lỗi này.

Trân trọng.

## Kiểm tra lại sau khi VNPT xử lý

Trong thư mục `backend`:

```powershell
java tools/CheckSmartCaTls.java
.\Test-SmartCaConnection.ps1
```

Kết quả Java cần có `Java HTTPS validation: VALID`; mã HTTP của HEAD có thể khác 200 tùy cách gateway xử lý route gốc. Sau đó mới kiểm tra `get_certificate` từ tài khoản SmartRental đã xác minh định danh và nghiệm thu ký hai bên bằng SmartCA Demo. Không coi HEAD thành công là đã xác thực SP hoặc ký hợp đồng thành công.
