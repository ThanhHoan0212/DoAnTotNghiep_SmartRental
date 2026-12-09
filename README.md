# Hệ Thống Tìm Kiếm Phòng Trọ Thông Minh (Smart Rental System)

> Đồ án Tốt nghiệp: **"Phát triển hệ thống tìm kiếm phòng trọ thông minh: Tích hợp AI phát hiện gian lận và dự đoán xu hướng giá thuê"**

Hướng dẫn chạy web, Google Maps, dịch vụ AI và kiểm thử luồng tích hợp: [docs/LOCAL_WEB_AI.md](docs/LOCAL_WEB_AI.md).

---

## 1. Cấu Trúc Dự Án

- **`backend/`**: Spring Boot 3.3.3 + PostgreSQL 15 + Spring Security + JWT + Flyway.
- **`frontend/`**: React 19 + TypeScript + Vite.
- **`mobile-app/`**: React Native + Expo Router (Android/iOS), dùng chung REST API của backend.

---

## 2. Các Module Đã Hoàn Thành

### Module 1: Quản lý Người dùng & Xác thực (User & Authentication)
- Đăng ký tài khoản (Người thuê `TENANT`, Chủ nhà `LANDLORD`).
- Đăng nhập JWT (Access Token + Refresh Token lưu database, cơ chế thu hồi token).
- Quên mật khẩu, đổi mật khẩu, xem và cập nhật hồ sơ cá nhân.
- Admin quản lý và khóa/mở khóa tài khoản người dùng.

### Module 2: Quản lý Tin đăng Phòng trọ & Tiện ích (RoomListing & Amenity)
- Danh mục tiện ích phòng trọ (`Amenity`): Wifi, Điều hòa, Nóng lạnh, Chỗ để xe, v.v.
- Tin đăng phòng trọ (`Room`): Tiêu đề, mô tả, giá thuê, diện tích, địa chỉ, quận huyện, tọa độ, lượt xem.
- Hình ảnh phòng trọ (`RoomImage`): Hỗ trợ nhiều ảnh cho mỗi phòng trọ, chỉ định ảnh đại diện chính.
- Bảng trung gian Many-to-Many `room_amenities` chuẩn 3NF kết nối Phòng trọ và Tiện ích.
- CRUD tin đăng, tự động tăng `view_count` khi xem chi tiết.
- Phân quyền: Chủ nhà và Admin được đăng tin (`POST /api/v1/rooms`), chỉnh sửa và xóa tin của mình; Admin có quyền kiểm duyệt tin (`APPROVED`, `REJECTED`, `HIDDEN`).
- Giao diện Frontend: Trang danh sách phòng trọ kèm bộ lọc (quận huyện, giá, tiện ích), trang chi tiết phòng kèm gallery và thông tin chủ nhà, trang đăng tin phòng mới (`/post-room`).

---

## 3. Hướng Dẫn Khởi Chạy Hệ Thống

### Bước 1: Khởi động Cơ sở dữ liệu PostgreSQL
```bash
cd backend
docker-compose up -d postgres
```

### Bước 2: Chạy Backend Spring Boot (Cổng 8080)
```bash
cd backend
java -jar target/smart-rental-backend-0.0.1-SNAPSHOT.jar
```
- Swagger UI: `http://localhost:8080/swagger-ui/index.html`

### Bước 3: Chạy Frontend React (Cổng 5173)
```bash
cd frontend
npm run dev
```
- Truy cập Web App tại: `http://localhost:5173`

---

## Triển khai bản demo web

1. Tạo một Blueprint trên Render từ nhánh triển khai và chọn `render.yaml`. Nhập `BOOTSTRAP_ADMIN_EMAIL` và `BOOTSTRAP_ADMIN_PASSWORD` trực tiếp trên Render. Dùng email riêng và mật khẩu từ 16 ký tự, tối đa 72 byte UTF-8. Blueprint tạo một PostgreSQL trống và tự sinh `JWT_SECRET`.
2. Kiểm tra `GET /api/v1/amenities` trên URL HTTPS của Render. Trên Vercel, nhập cùng nhánh Git, chọn thư mục gốc `frontend` và Node.js `24.x`. Cấu hình `frontend/vercel.json` chuyển `/api` đến `smartrental-api.onrender.com`. Nếu dùng một backend khác, cập nhật URL trong file này.
3. Đặt `CORS_ALLOWED_ORIGINS` trên Render bằng URL HTTPS của Vercel. Kiểm tra trang danh sách phòng, tải lại một đường dẫn như `/contracts`, và đăng nhập bằng tài khoản quản trị đã tạo.

Thêm `CLOUDINARY_URL` trên Render để bật tải ảnh. Bản demo dùng [PostgreSQL miễn phí của Render](https://render.com/docs/free#free-postgres), hết hạn sau 30 ngày.

Để bật OTP trên Render, xác minh địa chỉ gửi trong Brevo và tạo API key. Thêm `BREVO_API_KEY` và `BREVO_SENDER_EMAIL` trong **Environment** của dịch vụ Render rồi triển khai lại. Profile `prod` dùng Brevo qua HTTPS. Bản chạy local dùng Gmail SMTP với `MAIL_USERNAME` và `MAIL_PASSWORD`.

Để dùng Gmail API trên Render:

1. Bật [Gmail API](https://console.cloud.google.com/apis/library/gmail.googleapis.com) trong Google Cloud. Tạo OAuth client loại **Web application** và thêm redirect URI `https://developers.google.com/oauthplayground`. Nếu ứng dụng OAuth ở chế độ **Testing**, thêm tài khoản Gmail gửi thư vào danh sách test users.
2. Mở [Google OAuth 2.0 Playground](https://developers.google.com/oauthplayground/), bật **Use your own OAuth credentials** trong phần cài đặt, rồi nhập Client ID và Client Secret của bạn. Xin quyền `https://www.googleapis.com/auth/gmail.send` bằng tài khoản Gmail gửi thư và đổi authorization code lấy refresh token.
3. Trong phần **Environment** của Render, đặt `MAIL_PROVIDER=gmail-api`, `GMAIL_OAUTH_CLIENT_ID`, `GMAIL_OAUTH_CLIENT_SECRET`, `GMAIL_OAUTH_REFRESH_TOKEN` và `GMAIL_SENDER_EMAIL`. `GMAIL_SENDER_EMAIL` là tài khoản Gmail đã cấp quyền. Triển khai lại và thử yêu cầu OTP.

Google cấp refresh token 7 ngày cho ứng dụng OAuth bên ngoài ở chế độ **Testing** khi dùng quyền Gmail. Giữ Client Secret và refresh token trong biến môi trường của Render. [Quy định về thời hạn token](https://developers.google.com/identity/protocols/oauth2#expiration)

Để bật xác thực VNPT eKYC trên Render, đặt `VNPT_EKYC_ACCESS_TOKEN`, `VNPT_EKYC_TOKEN_ID` và `VNPT_EKYC_TOKEN_KEY` trong **Environment**. Dùng bộ thông tin do VNPT cấp cho cùng môi trường và thay access token khi hết hạn. Khi phát triển local, cấu hình các biến tương ứng trong `backend/.env`.

### Trợ lý OpenAI trên Render

Đặt `OPENAI_API_KEY` trong **Environment** của backend `smartrental-api` rồi deploy lại. Model mặc định là `gpt-5-mini`. Có thể chọn model hỗ trợ Structured Outputs bằng `OPENAI_MODEL`. Backend giới hạn mặc định 20 yêu cầu mỗi phút cho mỗi instance. Đặt các biến tương tự trong `backend/.env` để thử với Spring Boot local. Chatbot dùng dữ liệu tin đăng công khai từ SmartRental và giữ lịch sử ngắn theo phiên trong bộ nhớ của backend.

Render và Docker Compose mặc định chạy tìm kiếm và gợi ý phòng bằng backend Java. Dự báo giá và đánh giá rủi ro tin đăng tiếp tục dùng mô hình Python khi bật `AI_SERVICE_ENABLED=true` và trỏ `AI_SERVICE_BASE_URL` tới dịch vụ đó. Với Docker Compose, bật thêm profile `legacy-ai` để chạy dịch vụ Python.

## 4. Tài Khoản Demo Khi Chạy Local

| Vai trò | Email | Mật khẩu | Ghi chú |
|---|---|---|---|
| **Quản trị viên (Admin)** | `admin@phongtro.vn` | `Admin@123` | Toàn quyền duyệt tin, xem thống kê |
| **Chủ nhà (Landlord)** | Tự đăng ký qua `/register` (chọn vai trò "Chủ nhà") | Mật khẩu tự đặt | Đăng tin, sửa/xóa tin của mình |
| **Người thuê (Tenant)** | Tự đăng ký qua `/register` (chọn vai trò "Người thuê") | Mật khẩu tự đặt | Tìm kiếm, xem chi tiết phòng trọ |

---

## 5. Ứng Dụng Mobile Android/iOS

Ứng dụng được đặt trong `mobile-app/`, viết bằng React Native + Expo. Các luồng hiện có gồm đăng nhập/đăng ký, duyệt và tìm phòng bằng AI, xem chi tiết, lưu yêu thích, nhắn tin, gửi yêu cầu thuê, theo dõi hợp đồng và đăng tin dành cho chủ nhà.

### Chạy bằng Expo Go

1. Khởi động PostgreSQL và backend theo các bước ở trên.
2. Tạo `mobile-app/.env` từ `mobile-app/.env.example` và đặt `EXPO_PUBLIC_API_URL` trỏ tới backend.
3. Chạy `npm install` và `npx expo start` trong `mobile-app/`.
4. Mở QR bằng Expo Go, hoặc nhấn `a` để mở Android emulator.

Địa chỉ mặc định dành cho Android emulator là `http://10.0.2.2:8080/api/v1`. Với iOS simulator dùng `http://localhost:8080/api/v1`. Khi dùng điện thoại thật, thay `localhost` hoặc `10.0.2.2` bằng địa chỉ IPv4 của máy chạy backend trên cùng mạng Wi-Fi.

JWT được lưu bằng Expo SecureStore trên Android/iOS và tự làm mới bằng refresh token. Tin đăng mới dùng ảnh qua URL; tải ảnh trực tiếp từ thư viện điện thoại chưa được nối với backend.
