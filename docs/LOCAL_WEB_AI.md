# Chạy web với Google Maps và AI

Nhánh tích hợp: `feature/Tuan`. Chạy các lệnh sau từ thư mục dự án, mỗi dịch vụ trong một terminal riêng.

## Khởi động

Yêu cầu: Node.js, JDK 21, PostgreSQL và Python 3.12. PostgreSQL phải chạy; cấu hình kết nối đặt trong `backend/.env` theo `backend/.env.example`.

```powershell
# Terminal 1: AI. Lần đầu cần cài Python: py install 3.12
powershell -File .\ai-service\start-local.ps1 -InstallDependencies
```

Các lần sau có thể bỏ `-InstallDependencies`. Script dùng `.venv`, không dùng môi trường `venv` cũ được sao chép từ máy khác. Thư viện được cố định trong `requirements-lock.txt`.

```powershell
# Terminal 2: biên dịch và khởi động backend hiện tại
powershell -File .\backend\start-local.ps1
```

Script backend luôn biên dịch trước khi chạy để tránh dùng JAR cũ. Chỉ dùng `-SkipBuild` sau khi đã chạy Maven package thành công. Nếu cổng 8080 thuộc ứng dụng khác, script sẽ dừng và báo lỗi.

```powershell
# Terminal 3: web
cd frontend
npm ci
npm run dev
```

Mở <http://localhost:5173>. API backend ở cổng 8080, tài liệu AI ở <http://127.0.0.1:8000/docs>. `AI_SERVICE_API_KEY` của backend phải khớp `INTERNAL_API_KEY` của AI; script AI đọc khóa backend từ `.env` nếu chưa có biến môi trường riêng. Không đặt khóa nội bộ trong mã frontend.

## Vị trí mã nguồn

- Google Maps: `frontend/src/components/RoomLocation.tsx`, `frontend/src/utils/roomLocation.ts`; được dùng trên thẻ phòng và trang chi tiết. Ưu tiên tọa độ hợp lệ, nếu thiếu thì tìm bằng địa chỉ đầy đủ. Đây là liên kết mở Google Maps, không yêu cầu khóa Maps JavaScript API.
- Chatbot: `frontend/src/components/ChatbotWidget.tsx` → `AiController` → `RentalChatbotService` → `ai-service/app/services/chatbot_service.py`. Backend lấy phòng thực từ DB, kiểm tra quyền xem và gửi danh sách phòng còn trống cho AI. Danh tính tài khoản lấy từ xác thực; không tin thông tin phòng hoặc user ID do trình duyệt tự gửi.
- Gợi ý: `RoomRecommendationService` gửi phòng còn trống và sở thích hợp lệ; kết quả phải khớp UUID của phòng trong DB. Không lấy phòng mẫu để thay cho kết quả không tồn tại.
- Kiểm duyệt: `RoomModerationService` đánh giá khi đăng/sửa tin. AI chỉ đưa ra dấu hiệu hỗ trợ; quản trị viên quyết định, có lý do và kiểm tra phiên bản. Khi AI lỗi, kết quả là chưa đánh giá được, không tự chuyển thành rủi ro thấp hoặc duyệt tin.
- Dự báo: dùng giá hai tháng liên tiếp của đúng khu vực và loại phòng; dự báo đúng một tháng sau kỳ dữ liệu cuối cùng. API và giao diện ghi rõ kỳ dữ liệu, kỳ dự báo và nguồn mô phỏng. Không coi giá mẫu là giá thị trường hiện tại. Thiếu mô hình, khu vực hoặc lịch sử thì báo chưa có dữ liệu, không tự điền giá cố định.

## Kiểm tra

Từ thư mục dự án, sau khi backend và AI đã chạy:

```powershell
node .\scripts\verify-web-ai.mjs
```

Script gọi API để kiểm tra DB, NLP, phòng gợi ý, câu hỏi Gò Vấp và câu hỏi tiếp theo, lịch sử chat, dữ liệu dự báo và quyền xem kiểm duyệt. Script không tạo hoặc sửa bản ghi DB.

```powershell
# Frontend (trong frontend)
npm run build
node --test tests/*.test.mjs

# Python (trong ai-service)
.\.venv\Scripts\python.exe -X utf8 -m pytest -q

# Backend (trong backend; AI phải chạy cho AiServiceLiveIntegrationTest)
.\.maven\apache-maven-3.9.6\bin\mvn.cmd test
```

Nếu thay dữ liệu hoặc mô hình giá, chạy từ `ai-service`:

```powershell
.\.venv\Scripts\python.exe -X utf8 -m app.ml.train_price_prediction --export-models
```

Lệnh xuất mô hình kèm hai quan sát cuối của từng chuỗi, nguồn dữ liệu và thông tin hiệu chỉnh khoảng dự báo; khởi động lại AI sau khi xuất. Báo cáo đánh giá dùng dữ liệu mô phỏng, chưa chứng minh độ chính xác trên thị trường thực.

Không commit `.venv`, `venv`, `__pycache__` hoặc log. Các file nguồn `.py`, mô hình và dữ liệu cần thiết phải được đưa vào Git cùng thay đổi tính năng.
