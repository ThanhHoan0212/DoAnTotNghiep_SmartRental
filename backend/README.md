# Hệ Thống Tìm Kiếm Phòng Trọ Thông Minh - Backend Service

> Đồ án tốt nghiệp: **"Phát triển hệ thống tìm kiếm phòng trọ thông minh: Tích hợp AI phát hiện gian lận và dự đoán xu hướng giá thuê"**

---

## 1. Công nghệ & Kiến trúc

- **Framework:** Spring Boot 3.3.3 (Java 17+)
- **Cơ sở dữ liệu:** PostgreSQL 15+
- **Quản lý Schema Migration:** Flyway (`src/main/resources/db/migration`)
- **Bảo mật:** Spring Security 6 + JJWT 0.12.6 (Access Token + Refresh Token trong Database)
- **Tài liệu API:** OpenAPI 3 / Swagger UI (`springdoc-openapi`)
- **Kiến trúc:** Layered Architecture (Controller → Service → Repository → Entity, DTO riêng biệt)
- **Containerization:** Docker & Docker Compose

---

## 2. Module 1: Quản lý Người dùng & Xác thực (User & Authentication)

### 2.1. Thiết kế Thực thể & Cơ sở Dữ liệu

1. **Bảng `users`**:
   - `id`: Khóa chính kiểu `UUID` (tạo tự động bằng `gen_random_uuid()` của PostgreSQL).
     - *Lý do dùng UUID thay vì số nguyên tự tăng:* Tránh lộ quy mô số lượng người dùng qua ID tuần tự, bảo mật hơn trước các cuộc tấn công quét ID, và thuận lợi cho việc tích hợp đồng bộ dữ liệu giữa Spring Boot và AI Service (Python FastAPI).
   - `email`: Duy nhất (`UNIQUE`), bắt buộc, dùng làm tên đăng nhập.
   - `password_hash`: Chuỗi mật khẩu băm theo thuật toán BCrypt với cost factor 10.
   - `full_name`: Họ và tên hiển thị.
   - `phone`: Số điện thoại duy nhất (`UNIQUE`).
   - `role`: Phân quyền người dùng (`TENANT`, `LANDLORD`, `ADMIN`).
   - `status`: Trạng thái tài khoản (`ACTIVE`, `INACTIVE`, `BANNED`).
   - `created_at`, `updated_at`: Được kiểm soát tự động bởi JPA Auditing.

2. **Bảng `refresh_tokens`**:
   - `id`: UUID.
   - `user_id`: Khóa ngoại trỏ đến `users(id)` với ràng buộc `ON DELETE CASCADE`.
   - `token`: Chuỗi token ngẫu nhiên dạng UUID duy nhất.
   - `expiry_date`: Thời điểm hết hạn (mặc định 7 ngày).
   - `revoked`: Cờ đánh dấu token đã bị thu hồi (khi người dùng đăng xuất hoặc đổi mật khẩu).
   - *Lý do lưu Refresh Token trong DB:* Cho phép Admin hoặc chính người dùng hủy phiên đăng nhập từ xa, hỗ trợ cơ chế Token Rotation ngăn chặn kẻ gian đánh cắp token.

---

## 3. Hướng dẫn Chạy Hệ thống

### Chạy trực tiếp trên Windows

Từ thư mục `backend`, chạy `./mvnw.cmd spring-boot:run` với JDK 17+ và PostgreSQL đang hoạt động. `JAVA_HOME` phải trỏ tới thư mục JDK chứa `bin/java.exe`. Trong `.env`, đặt chú thích trên dòng riêng, không gắn vào các giá trị số như `JWT_EXPIRATION_MS`.

Migration chữ ký SmartCA dùng V17 để tránh trùng V15/V16 trong database local. Profile `dev` cho phép giữ lịch sử migration không có trên nhánh hiện tại; checksum của các migration hiện có vẫn được kiểm tra. Khi triển khai `prod`, cần đầy đủ file migration tương ứng với database đích.

Nếu PostgreSQL vẫn truy cập được nhưng backend dừng với `Migration checksum mismatch`, hãy đối chiếu file migration với bản gốc đã áp dụng. V17–V21 và V23–V26 được giữ nguyên nội dung gốc để khớp lịch sử DB; thêm `IF NOT EXISTS` vào các file đã áp dụng cũng làm đổi checksum. Không sửa migration cũ hoặc tắt validation để né lỗi; thay đổi schema tiếp theo cần migration phiên bản mới.

### Cách 1: Chạy Database bằng Docker Compose (Khuyên dùng khi dev)

1. Khởi động PostgreSQL 15:
   ```bash
   docker-compose up -d postgres
   ```
2. Chạy ứng dụng Spring Boot từ IDE (IntelliJ IDEA / VS Code / Eclipse):
   - Mở class `PhongTroBackendApplication.java` và chọn **Run**.
   - Flyway sẽ tự động chạy file migration `V1__init_users_and_tokens.sql` để khởi tạo bảng và tài khoản Admin mẫu.

### Cách 2: Chạy toàn bộ hệ thống bằng Docker Compose

```bash
docker-compose up --build
```

---

## 4. Tài khoản Mặc định Khởi tạo

Khi khởi động lần đầu, Flyway sẽ tự động tạo tài khoản Quản trị viên (Admin) để kiểm thử:
- **Email:** `admin@phongtro.vn`
- **Mật khẩu:** `Admin@123`
- **Vai trò:** `ADMIN`

---

## 5. Danh sách API Module 1 (Swagger UI)

Sau khi ứng dụng khởi chạy thành công, truy cập Swagger UI tại:
👉 **`http://localhost:8080/swagger-ui/index.html`**

| Phương thức | Endpoint | Phân quyền | Mô tả |
|---|---|---|---|
| `POST` | `/api/v1/auth/register` | Public | Đăng ký tài khoản người dùng mới (`TENANT` / `LANDLORD`) |
| `POST` | `/api/v1/auth/login` | Public | Đăng nhập tài khoản, nhận Access Token + Refresh Token |
| `POST` | `/api/v1/auth/refresh-token` | Public | Cấp mới Access Token bằng Refresh Token |
| `POST` | `/api/v1/auth/logout` | Authenticated | Thu hồi Refresh Token để đăng xuất |
| `POST` | `/api/v1/auth/forgot-password` | Public | Gửi mã xác nhận khôi phục mật khẩu |
| `POST` | `/api/v1/auth/reset-password` | Public | Đặt lại mật khẩu mới với mã xác nhận |
| `GET` | `/api/v1/users/me` | Authenticated | Xem hồ sơ cá nhân |
| `PUT` | `/api/v1/users/me` | Authenticated | Cập nhật họ tên, số điện thoại, avatar |
| `PUT` | `/api/v1/users/me/change-password` | Authenticated | Đổi mật khẩu |
| `GET` | `/api/v1/users` | `ADMIN` | Phân trang danh sách người dùng (lọc theo role, status) |
| `PATCH` | `/api/v1/users/{id}/status` | `ADMIN` | Khóa hoặc kích hoạt lại tài khoản người dùng |

## 6. Quản trị và hỗ trợ hợp đồng

Sau khi đăng nhập bằng role `ADMIN`, frontend tự chuyển đến `/admin`: quản lý phòng, tài khoản, xử lý khiếu nại và báo cáo phân tích. API `/api/v1/admin/**` chỉ dành cho admin.

- Phòng: lọc, xem/sửa, duyệt, từ chối, ẩn và xóa phòng chưa phát sinh hợp đồng. Trạng thái giữ chỗ/đã thuê được kiểm soát qua hợp đồng.
- Tài khoản: tìm kiếm theo họ tên/email/điện thoại, lọc theo vai trò/trạng thái, khóa/mở khóa. Không cho phép khóa admin; tài khoản bị khóa không thể tiếp tục dùng JWT cũ.
- Hỗ trợ: vào **Hợp đồng → Hỗ trợ hợp đồng**. Chỉ người thuê/chủ nhà của hợp đồng được gửi yêu cầu; mỗi bên chỉ xem yêu cầu do mình gửi. Admin xem mã hợp đồng, phòng liên quan và phản hồi tại `/admin/complaints`. Đường dẫn cũ `/support` chuyển đến `/contracts`.
- Báo cáo: hiện trạng hệ thống, tăng trưởng theo tháng, cơ cấu tài khoản/tin đăng, nguồn cung và giá trung bình theo quận, hợp đồng tạo trong kỳ, tiền cọc VNPay thành công và xuất CSV. Tiền cọc là tiền thu hộ, không phải doanh thu nền tảng.

`POST /api/v1/complaints` yêu cầu `subject`, `category`, `description`, `contractId`. Backend kiểm tra người gửi thuộc hợp đồng và tự lấy phòng tương ứng. `GET /api/v1/complaints/mine?contractId=<uuid>` lọc yêu cầu của người đăng nhập theo hợp đồng. `PATCH /api/v1/admin/complaints/{id}` dùng `version` để tránh ghi đè khi xử lý đồng thời.

Migration V18 được giữ nguyên lịch sử đã áp dụng. V19 bổ sung liên kết hợp đồng cho khiếu nại; các bản ghi cũ vẫn được giữ lại. Chức năng tin tức đã gỡ.

Báo cáo: `GET /api/v1/admin/analytics?from=YYYY-MM-DD&to=YYYY-MM-DD`, tính đến hết ngày cuối theo giờ Việt Nam, mặc định 6 tháng, tối đa 3 năm. Các chỉ số hiện trạng và phân bố phòng/tài khoản không phụ thuộc bộ lọc ngày.

Kiểm tra backend: `./mvnw.cmd test`. Kiểm tra frontend: `npm run build` từ thư mục `frontend`.

## 7. Dữ liệu phòng mẫu (tùy chọn khi phát triển)

Script `scripts/seed-demo-rooms.sql` thêm 30 tin `APPROVED` có nhãn `[Mẫu]` ở 10 khu vực TP.HCM, giá 1,8–10,5 triệu/tháng, diện tích 16–52 m². Mỗi tin có 2 ảnh, tiện ích và địa chỉ minh họa cho Google Maps; không gán tọa độ giả. Đây là dữ liệu hư cấu, không phải tin cho thuê thực tế.

Chạy bằng `psql` vào đúng DB local sau khi backend đã chạy migration, từ thư mục `backend`:

```powershell
psql -X -v ON_ERROR_STOP=1 -h localhost -p 5432 -U postgres -d phongtro_db -f scripts/seed-demo-rooms.sql
```

Nhập mật khẩu PostgreSQL khi được hỏi (dùng thông tin trong `.env`). Script dùng admin mẫu và 10 tiện ích đã có, chạy trong transaction; UUID cố định giúp chạy lại không tạo bản ghi trùng. Script nằm ngoài Flyway để không tự thêm dữ liệu demo vào môi trường triển khai.

## Luồng kiểm duyệt tin đăng

Migration `V30__room_moderation_workflow.sql` bổ sung phiên bản kiểm duyệt, kết quả AI hiện tại và bảng lịch sử. Giữ nguyên các migration đã áp dụng trước đó.

1. Chủ trọ đã eKYC hoặc admin đăng phòng: lưu `PENDING`, đánh giá AI ở backend từ nội dung thực của tin, lưu trạng thái `CHECKED` hoặc `UNAVAILABLE`. Admin đăng tin cũng cần quyết định duyệt riêng.
2. Admin vào **Quản trị → Phòng cho thuê** (mặc định lọc chờ duyệt), chọn **Xem hồ sơ / kiểm duyệt**. Hồ sơ gồm chủ trọ, địa chỉ, ảnh, mô tả, tiện ích, kết quả AI và lịch sử. AI chỉ hỗ trợ, không tự quyết định duyệt hay từ chối.
3. Mọi quyết định duyệt/từ chối/ẩn yêu cầu lý do 5–2000 ký tự và phiên bản hồ sơ đang xem. Quyết định dùng khóa dòng, kiểm tra hợp đồng, lưu người xử lý, thời gian, trạng thái cũ/mới, lý do và snapshot AI, đồng thời tạo thông báo theo tùy chọn thông báo của chủ trọ. Đồng bộ gợi ý chỉ thực hiện sau khi transaction duyệt commit.
4. Chủ trọ mở **Tin của tôi** (`/my-rooms`) để xem kết quả và lịch sử, sửa nội dung/ảnh hoặc gửi duyệt lại. Mọi sửa nội dung đều đưa tin về `PENDING` và đánh giá lại AI. Ẩn tin chỉ chuyển sang `HIDDEN`; mở lại phải gửi duyệt, không tự chuyển `APPROVED`.
5. Khách và tài khoản khác không được xem chi tiết tin `PENDING`, `REJECTED`, `HIDDEN`. Hồ sơ AI/lịch sử chỉ dành cho chủ tin và admin. Phòng `RESERVED`/`RENTED` hoặc có hợp đồng hiệu lực không được đổi nội dung/trạng thái bằng luồng kiểm duyệt.

Các API:

| API | Quyền | Mục đích |
|---|---|---|
| `GET /api/v1/rooms/{id}/moderation` | Chủ tin / admin | Kết quả dành cho người đăng; chỉ admin nhận thêm snapshot AI và nhật ký nội bộ |
| `POST /api/v1/rooms/{id}/moderation/recheck` | Admin | Đánh giá lại AI; body `{ "version": 0 }` |
| `PATCH /api/v1/rooms/{id}/status` | Admin | Body `{ "status": "APPROVED", "reason": "Đã xác minh địa chỉ và ảnh", "version": 0 }` |
| `PUT /api/v1/rooms/{id}` | Chủ tin / admin | Sửa và gửi duyệt lại; không cho phép gửi `APPROVED`/`REJECTED`/trạng thái hợp đồng |

Tin thay đổi hoặc AI được đánh giá lại sau khi admin mở hồ sơ sẽ làm phiên bản cũ hết hiệu lực: API trả `409`, cần tải lại trước khi quyết định. Khi AI không phản hồi hoặc kết quả sai thang điểm 0–1, hồ sơ hiển thị chưa có kết quả, không gán rủi ro thấp. API tiền kiểm AI trả `503` khi dịch vụ không sẵn sàng, việc gửi tin vẫn được phép để chờ duyệt thủ công.

Lịch sử không bị sửa/xóa theo thao tác xóa tin; nhật ký nội bộ dành cho admin giới hạn 50 sự kiện gần nhất. Người đăng xem `publisherResult`: thông báo theo trạng thái hiện tại, lý do quản trị viên, thời gian cập nhật, hướng dẫn và hành động tiếp theo. API không trả snapshot AI hay nhật ký nội bộ cho chủ tin thông thường. Trang Tin đăng của tôi chỉ hiển thị kết quả này, kể cả khi tài khoản đang xem là admin có tin riêng.

Kết quả lấy sự kiện có ý nghĩa gần nhất, bỏ qua các lần đánh giá lại AI. Gửi duyệt lại hiển thị đang chờ duyệt và không lấy lý do từ chối cũ làm kết quả mới. Tin cũ chưa có lịch sử vẫn được mô tả đúng trạng thái, không tạo lý do hoặc thời gian giả. Thông báo kết quả dùng tiếng Việt và nêu hướng xử lý, không gửi mã `APPROVED`/`REJECTED` cho người đăng. Trang tự tải lại số liệu và kết quả đang mở khi quay lại tab, có nút Làm mới số liệu.

Kiểm thử: `RoomServiceTest`, `RoomModerationServiceTest` kiểm tra quyền, chặn tự duyệt, bảo vệ hợp đồng, lỗi AI, snapshot, lý do, phiên bản cũ và gửi duyệt lại. Kèm `RoomMapperTest`, `RoomRecommendationServiceTest`: tổng cộng 30 kiểm thử đã đạt khi triển khai thay đổi này.

## Lượt xem tin đăng

- `GET /api/v1/rooms/{id}` chỉ đọc nội dung, không tăng bộ đếm. Tải danh sách, gợi ý, form sửa và hồ sơ kiểm duyệt không tính lượt xem.
- Khi trang chi tiết tải thành công và phiên đăng nhập đã xác định, web gọi `POST /api/v1/rooms/{id}/views` cho từng tin, với body `{ "visitorId": "UUID-của-trình-duyệt" }`. Response gồm `roomId`, `viewCount`, `counted`, `reason`. `COUNTED` là đã cộng, `RECENT_VIEW` là đã xem chính tin này trong 30 phút, `MANAGEMENT_PREVIEW` là lượt của quản trị viên/chủ tin. Giao diện không tự bỏ qua yêu cầu theo vai trò; backend quyết định và UI hiển thị lý do khi không cộng. Cửa sổ chống trùng áp dụng riêng từng tin, không giới hạn một lượt cho toàn website.
- Với người đã đăng nhập, backend dùng ID tài khoản thực; `visitorId` không thể dùng để giả danh tài khoản. Khách chưa đăng nhập dùng UUID ngẫu nhiên được web lưu trong localStorage; không thu thập IP để nhận diện.
- Chủ tin và admin không làm tăng lượt xem. Khách/tài khoản khác chỉ có thể ghi nhận trên tin công khai (`APPROVED`, `RESERVED`, `RENTED`); tin chưa duyệt, bị từ chối hoặc đang ẩn trả `404`.
- Migration `V31__deduplicate_room_views.sql` lưu một mốc tính gần nhất cho mỗi cặp tin/người xem. Mỗi cặp được tính tối đa một lượt trong 30 phút; các lần xem lặp không kéo dài cửa sổ. Khóa dòng, upsert và tăng bộ đếm cùng transaction để tránh tăng trùng/mất lượt khi nhiều request đồng thời. Dữ liệu chống trùng vẫn còn sau khi khởi động lại backend.
- React StrictMode hoặc quay lại/tải lại trang không được cộng thêm trong cửa sổ 30 phút. Kết quả hiển thị lấy bộ đếm từ DB sau khi ghi nhận, không tự cộng số ở giao diện. Lỗi ghi nhận không làm mất nội dung tin đã tải được.
- Đây là số lượt xem theo tài khoản/trình duyệt, không phải số người duy nhất hay hệ thống chống bot. Khách xóa dữ liệu trình duyệt, chuyển trình duyệt hoặc chuyển từ khách sang tài khoản có thể được nhận diện là người xem khác. Khi storage bị chặn, ID dự phòng chỉ tồn tại trong bộ nhớ trang.

Kiểm thử backend: `RoomViewServiceTest`, `RoomServiceTest`. Kiểm thử ID trình duyệt: từ thư mục `frontend`, chạy `node --test tests/roomViews.test.mjs`.

## Tìm kiếm gần đây của trợ lý AI

`V32__deduplicate_recent_searches.sql` gộp các lịch sử trùng tiêu chí theo từng tài khoản, giữ ID và thời gian mới nhất. Khóa tiêu chí chuẩn hóa Unicode, chữ hoa/thường, khoảng trắng và các trường query/quận/giá; các mức giá hoặc quận khác nhau vẫn là tìm kiếm riêng.

Lưu lịch sử dùng upsert với khóa duy nhất trong PostgreSQL. Chọn lại một gợi ý chỉ cập nhật thời gian của mục đã có và đưa lên đầu danh sách, không thêm mục mới ngay cả khi nhiều request đến đồng thời. Web cũng loại trùng dữ liệu cũ trước khi hiển thị; tối đa 10 mục khác nhau. Xóa một mục vẫn dùng ID của mục đó như trước.

Kiểm thử: `SearchHistoryServiceTest`; frontend chạy `node --test tests/recentSearches.test.mjs tests/roomSearch.test.mjs`.
