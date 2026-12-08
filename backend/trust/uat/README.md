# CA được chọn cho SmartCA UAT cục bộ

`vnpt-root-ca.pem` là CA tự ký `VNPT SMARTCA 2027`, đã lấy qua Test API trên cổng đối tác HTTPS chính thức của VNPT. Nguồn và metadata được giữ ở [../unverified/README.md](../unverified/README.md).

Theo yêu cầu hoàn thiện cấu hình ký thử của dự án, bản CA này được chọn riêng cho local UAT. Chữ ký tự ký, quyền CA và thời hạn đã được kiểm tra; backend khóa tệp theo fingerprint SHA-256 sau:

```text
4A807E5AEB67976040AF2965D3C2AAC87E76954ED86A488D1C8ABD3AB596AB49
```

`VNPT_SMARTCA_TRUSTED_CA_UAT_ONLY=true` chặn dùng CA này với gateway production hoặc profile ngoài dev/test/local. Tệp thay đổi hoặc fingerprint sai sẽ bị từ chối. Không import vào truststore Windows/Java.

Fingerprint chưa được VNPT xác nhận qua một nguồn độc lập; lựa chọn này chỉ phục vụ tích hợp thử nghiệm UAT theo nguồn cổng đối tác đã lấy, không thay thế việc phê duyệt CA cho production. Kiểm tra thu hồi vẫn bật. Không bỏ kiểm tra HTTPS của API.
