# CA UAT lấy từ cổng đối tác VNPT

Ngày lấy: 08/12/2026.

Tệp `vnpt-uat-root-ca.pem` được trích từ `chain_data.ca_cert` của phản hồi `v1/credentials/get_certificate` trên môi trường UAT, thông qua màn hình Test API của cổng HTTPS `doitac-smartca.vnpt.vn` đang đăng nhập. `root_cert` trong phản hồi này trống. Không lưu toàn bộ phản hồi, chứng thư cá nhân hoặc thông tin xác thực.

Chứng thư CA tự cấp và chữ ký tự ký đã được kiểm tra bằng Java X.509; quyền CA/keyCertSign và thời hạn hiện tại hợp lệ.

- Chủ thể và tổ chức cấp: `CN=VNPT SMARTCA 2027, OU=VNPT-SMARTCA Trust Network, O=VNPT Group, C=VN`.
- Có hiệu lực: `2026-05-12T08:16:21Z`.
- Hết hạn: `2031-05-11T08:16:20Z`.
- Fingerprint SHA-256 của chứng thư DER: `4A807E5AEB67976040AF2965D3C2AAC87E76954ED86A488D1C8ABD3AB596AB49`.

Tệp `vnpt-uat-1-ca_cert.pem` giữ CA gốc như phần dữ liệu API; tệp `vnpt-uat-root-ca.pem` chứa cùng chứng thư, được định dạng PEM 64 ký tự/dòng.

## Trạng thái tin cậy

Chưa đối chiếu fingerprint với nguồn độc lập do VNPT xác nhận. Kiểm tra chữ ký tự ký chỉ chứng minh tính nhất quán của chứng thư, chưa thay thế bước xác nhận nguồn CA tin cậy cho production.

Cập nhật cùng ngày theo yêu cầu hoàn thiện cấu hình ký thử: bản sao CA được chọn riêng cho local UAT ở [../uat/README.md](../uat/README.md), có khóa fingerprint và giới hạn môi trường. Không thay đổi truststore Windows/Java.

Sau khi đối chiếu fingerprint qua nguồn chính thức, quản trị viên có thể đưa CA vào đường dẫn cấu hình `VNPT_SMARTCA_TRUSTED_CERTIFICATES_PEM`. Chứng thư HTTPS của gateway VNPT là phần kiểm tra riêng.
