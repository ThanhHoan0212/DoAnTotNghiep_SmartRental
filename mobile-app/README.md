# SmartRental Mobile

Ứng dụng Android/iOS dùng React Native, Expo Router và TypeScript. Ứng dụng gọi trực tiếp REST API hiện có trong `backend/`.

## Tính năng

- Đăng ký và đăng nhập bằng JWT; lưu phiên trên thiết bị với Expo SecureStore, tự làm mới access token.
- Duyệt phòng đã duyệt, lọc khu vực, tìm bằng ngôn ngữ tự nhiên qua AI, xem ảnh/tiện ích/thông tin chủ nhà.
- Lưu và bỏ lưu phòng yêu thích.
- Bắt đầu cuộc trò chuyện từ tin đăng, xem lịch sử và gửi tin nhắn văn bản.
- Gửi yêu cầu thuê, xem trạng thái hợp đồng; chủ nhà có thể chấp nhận hoặc từ chối yêu cầu.
- Chủ nhà tạo tin đăng và theo dõi trạng thái kiểm duyệt.

Chọn tối đa 10 ảnh từ thư viện, tự chuyển sang JPG và thu nhỏ cạnh dài về tối đa 1920 px, sau đó tải qua backend lên Cloudinary. Không lưu khóa Cloudinary trong ứng dụng.

## Cấu hình API

Sao chép `.env.example` thành `.env`. Khi chạy Expo Go bằng LAN, để trống:

```env
EXPO_PUBLIC_API_URL=
```

Ứng dụng dùng IP máy đang chạy Expo và cổng backend 8080. Không dùng IP WSL/Hyper-V cho điện thoại thật. Backend ở máy khác hoặc bản phát hành phải đặt URL đầy đủ, ví dụ `https://api.example.com/api/v1`.

- Chạy từ PowerShell: `powershell -File .\start.ps1`. Script chọn card mạng có gateway, kiểm tra backend và mở Expo LAN.
- Chỉ kiểm tra địa chỉ và backend: `powershell -File .\start.ps1 -CheckOnly`.
- Android emulator có thể đặt `http://10.0.2.2:8080/api/v1`; iOS simulator có thể đặt `http://localhost:8080/api/v1`.
- Điện thoại và máy tính cần cùng Wi-Fi. Cho phép Expo Go truy cập mạng nội bộ trong cài đặt điện thoại. Backend cần được Windows Firewall cho phép trên mạng riêng.
- Expo tunnel không chuyển tiếp cổng backend. Chạy khác mạng cần URL HTTPS riêng cho backend, đặt trong `.env` rồi khởi động lại Expo với `--clear`.
- Không đưa khóa Cloudinary vào biến EXPO_PUBLIC_.

## Khởi chạy

1. Khởi động PostgreSQL và backend Spring Boot theo hướng dẫn ở README gốc.
2. Trong thư mục `mobile-app/`, chạy `npm install`.
3. Chạy `npx expo start`.
4. Dùng Expo Go quét QR, hoặc mở Android emulator rồi nhấn `a` trong terminal Expo.

`npm run typecheck` kiểm tra kiểu TypeScript. Build iOS cục bộ cần macOS; có thể chạy ứng dụng iOS qua Expo Go hoặc dùng dịch vụ build Expo.
