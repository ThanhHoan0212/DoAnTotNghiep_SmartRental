# SmartRental Mobile

Ứng dụng Android/iOS dùng React Native, Expo Router và TypeScript. Ứng dụng gọi trực tiếp REST API hiện có trong `backend/`.

## Tính năng

- Đăng ký và đăng nhập bằng JWT; lưu phiên trên thiết bị với Expo SecureStore, tự làm mới access token.
- Duyệt phòng đã duyệt, lọc khu vực, tìm bằng ngôn ngữ tự nhiên qua AI, xem ảnh/tiện ích/thông tin chủ nhà.
- Lưu và bỏ lưu phòng yêu thích.
- Bắt đầu cuộc trò chuyện từ tin đăng, xem lịch sử và gửi tin nhắn văn bản.
- Gửi yêu cầu thuê, xem trạng thái hợp đồng; chủ nhà có thể chấp nhận hoặc từ chối yêu cầu.
- Chủ nhà tạo tin đăng và theo dõi trạng thái kiểm duyệt.

Ảnh tin đăng hiện nhận URL ảnh. Chức năng chọn/tải ảnh trực tiếp từ điện thoại chưa được nối vì API đăng phòng hiện nhận URL ảnh.

## Cấu hình API

Sao chép `.env.example` thành `.env` và đặt địa chỉ máy chạy backend:

```env
EXPO_PUBLIC_API_URL=http://10.0.2.2:8080/api/v1
```

- Android emulator: `10.0.2.2` trỏ về máy tính đang chạy emulator.
- iOS simulator: dùng `http://localhost:8080/api/v1`.
- Điện thoại thật: dùng IPv4 LAN của máy tính, ví dụ `http://192.168.1.20:8080/api/v1`; hai thiết bị cần cùng mạng và firewall cho phép kết nối cổng 8080.

## Khởi chạy

1. Khởi động PostgreSQL và backend Spring Boot theo hướng dẫn ở README gốc.
2. Trong thư mục `mobile-app/`, chạy `npm install`.
3. Chạy `npx expo start`.
4. Dùng Expo Go quét QR, hoặc mở Android emulator rồi nhấn `a` trong terminal Expo.

`npm run typecheck` kiểm tra kiểu TypeScript. Build iOS cục bộ cần macOS; có thể chạy ứng dụng iOS qua Expo Go hoặc dùng dịch vụ build Expo.
