# Tải ảnh lên Cloudinary

Backend nhận `POST /api/v1/media/images` (multipart: `file`, `purpose`, `contractId` nếu là ảnh riêng tư). Yêu cầu đăng nhập và tài khoản đang hoạt động. Khóa dịch vụ chỉ đặt trong `backend/.env`:

```env
CLOUDINARY_URL=cloudinary://API_KEY:API_SECRET@CLOUD_NAME
```

Thay các giá trị mẫu bằng thông tin từ Cloudinary Console; không commit `.env`. Khởi động lại backend sau khi đổi cấu hình.

- `ROOM`: chủ nhà hoặc admin, URL ảnh công khai để hiển thị tin.
- `AVATAR`: ảnh đại diện công khai.
- `METER`: chủ nhà của hợp đồng hoặc admin; bắt buộc `contractId`.
- `EVIDENCE`: một bên trong hợp đồng hoặc admin; bắt buộc `contractId`.

Ảnh `METER`/`EVIDENCE` dùng loại Cloudinary `authenticated`. Database lưu đường dẫn `/api/v1/media/images/{id}/content`; backend kiểm tra chủ sở hữu/các bên của hợp đồng/admin trước khi tải nội dung, không dùng URL công khai cho ảnh riêng tư. Web dùng `UploadedImage` để lấy ảnh qua JWT và giải phóng object URL khi đóng.

Chấp nhận JPG/PNG/GIF tối đa 5 MB, 20 triệu điểm ảnh; xác minh nội dung ảnh phía server thay vì tin tên file hoặc MIME từ client. Mobile chuyển ảnh sang JPEG và thu nhỏ cạnh dài về 1920 px. Tin phòng chọn tối đa 10 ảnh và chọn ảnh chính. Các URL ảnh cũ vẫn hiển thị, ảnh mới được tải từ tập tin.

Migration `V36__uploaded_images.sql` lưu nguồn ảnh, người tải, mục đích và hợp đồng liên quan. Không sửa migration đã chạy.

Kiểm thử Cloudinary thực tế có thể chạy test `CloudinaryImageStorageIntegrationTest` khi đặt `RUN_CLOUDINARY_SMOKE=true` và `CLOUDINARY_URL` hợp lệ trong môi trường test. Test chỉ tạo ảnh 2×2 không có dữ liệu cá nhân, sau đó xóa ảnh thử.
