# SmartRental AI Service

> **Dịch vụ AI độc lập** cho đồ án: *"Phát triển hệ thống tìm kiếm phòng trọ thông minh: Tích hợp AI phát hiện gian lận và dự đoán xu hướng giá thuê"*.

Service này được xây dựng bằng **Python 3.12 + FastAPI**, giao tiếp với Backend chính (**Java Spring Boot**) qua REST API nội bộ với bảo mật header `X-Internal-Api-Key`.

---

## 1. Cấu trúc thư mục

```
ai-service/
├── app/
│   ├── main.py                     # Khởi tạo FastAPI app, middleware, global error handling
│   ├── core/
│   │   ├── config.py               # Quản lý cấu hình đọc từ .env (Pydantic v2 BaseSettings)
│   │   └── security.py             # Xác thực API Key nội bộ (X-Internal-Api-Key)
│   ├── api/                        # API Routers cho từng module nghiệp vụ AI
│   │   ├── nlp_router.py           # Phân tích câu truy vấn tự nhiên
│   │   ├── chatbot_router.py       # Chatbot tư vấn phòng trọ
│   │   ├── recommendation_router.py# Gợi ý phòng trọ (Content-based filtering)
│   │   ├── fraud_router.py         # Phát hiện tin đăng gian lận / bất thường
│   │   └── price_prediction_router.py # Dự đoán xu hướng giá thuê
│   ├── schemas/                    # Pydantic v2 Request/Response Schemas
│   │   └── common.py               # Response chuẩn & Health check schema
│   ├── services/                   # Logic nghiệp vụ AI & thuật toán
│   ├── models/                     # Model đã huấn luyện (.pkl, .joblib)
│   └── ml/                         # Scripts huấn luyện & đánh giá mô hình
│       ├── train_recommendation.py
│       ├── train_fraud_detection.py
│       └── train_price_prediction.py
├── data/                           # Dataset mẫu & synthetic data phục vụ training/testing
├── tests/                          # Unit & integration tests với pytest + httpx
├── requirements.txt                # Danh sách thư viện Python
├── Dockerfile                      # Containerization cho AI Service
├── .env.example                    # Mẫu cấu hình môi trường
└── README.md
```

---

## 2. Yêu cầu hệ thống & Cài đặt

### Yêu cầu:
- Python 3.11+ (khuyến nghị Python 3.12)
- pip & venv

### Các bước cài đặt:

1. **Tạo và kích hoạt môi trường ảo (Virtual Environment):**
   ```bash
   # Tại thư mục ai-service:
   python -m venv venv

   # Kích hoạt trên Windows PowerShell:
   .\venv\Scripts\Activate.ps1

   # Kích hoạt trên Linux/macOS:
   source venv/bin/activate
   ```

2. **Cài đặt thư viện phụ thuộc:**
   ```bash
   pip install -r requirements.txt
   ```

3. **Cấu hình môi trường:**
   Tạo file `.env` từ `.env.example`:
   ```bash
   cp .env.example .env
   ```

4. **Chạy kiểm thử (Automated Tests):**
   ```bash
   pytest
   ```

5. **Khởi chạy AI Service cục bộ:**
   ```bash
   uvicorn app.main:app --host 0.0.0.0 --port 8000 --reload
   ```

---

## 3. Tài liệu API (Swagger UI)

Khi service đang chạy:
- **Swagger UI:** `http://localhost:8000/docs`
- **ReDoc:** `http://localhost:8000/redoc`
- **Health Check công khai:** `GET http://localhost:8000/health`
- **Health Check bảo mật nội bộ:** `GET http://localhost:8000/ai/health/secure` (Header: `X-Internal-Api-Key: smartrental-ai-secret-key-2026`)

---

## 4. Bảo mật & Tích hợp với Backend Spring Boot

- Giao tiếp giữa Spring Boot Backend và AI Service thông qua header:
  ```http
  X-Internal-Api-Key: smartrental-ai-secret-key-2026
  ```
- Định dạng phản hồi lỗi thống nhất:
  ```json
  {
    "success": false,
    "error_code": "ERROR_CODE_NAME",
    "message": "Mô tả chi tiết nguyên nhân lỗi"
  }
  ```

---

## 5. Danh sách các Module AI & Kết quả Thực nghiệm

Hệ thống AI Service bao gồm **6 Module hoàn chỉnh** được thiết kế khớp chuẩn với `AiServiceClient` của Spring Boot Backend:

### Module 1: Cấu trúc & Bảo mật cốt lõi
- Quản trị cấu hình tập trung qua Pydantic v2 `BaseSettings`.
- Kiểm tra bảo mật header `X-Internal-Api-Key`.
- Quản lý vòng đời startup/shutdown và error handler toàn cục.

### Module 2: Fraud Detection (Phát hiện gian lận tin đăng)
- **Endpoints:**
  - `POST /ai/fraud/check-listing`: Đánh giá dấu hiệu rủi ro với `fraud_score` từ 0 đến 1, `risk_level` (`LOW`, `MEDIUM`, `HIGH`), `is_fraud` và lý do cần kiểm tra. Đây không phải kết luận gian lận đã được xác minh.
  - `POST /ai/fraud/sync-listing`: Đồng bộ tin đăng vào kho dữ liệu phục vụ phát hiện trùng lặp nội dung.
- **Thuật toán & Feature Engineering:**
  - Isolation Forest (150 cây) kết hợp thống kê giá theo quận, TF-IDF để đối chiếu nội dung và luật nhận diện yêu cầu đặt cọc đáng ngờ. Luồng API kết hợp điểm giá/nội dung/từ khóa với trọng số 45%/35%/20% và quy tắc nâng mức cảnh báo.
- **Kết quả thực nghiệm:**
  - Kết quả tái lập mới nằm trong [báo cáo đánh giá](reports/evaluation_summary.md). Luồng API và Isolation Forest riêng được chấm riêng; không dùng số của mô hình thành phần để đại diện cho toàn hệ thống.

### Module 3: Recommendation System (Gợi ý phòng trọ cá nhân hóa)
- **Endpoints:**
  - `GET /ai/recommendation/{user_id}`: Gợi ý danh sách phòng trọ cho người dùng.
  - `POST /ai/recommendation/personalized`: Gợi ý có context bổ sung (danh sách yêu thích, tin đang xem).
  - `POST /ai/recommendation/sync-interaction`: Ghi nhận tương tác (`view`, `favorite`, `contact`).
  - `POST /ai/recommendation/sync-room`: Cập nhật phòng mới vào ma trận đặc trưng.
- **Thuật toán:**
  - Content-Based Filtering với TF-IDF trên tiện ích, mô tả và khoảng cách cosine trên không gian chuẩn hóa `[price, area, district, latitude, longitude]`.
  - Chiến lược Cold-Start Popularity Recommender dựa trên điểm số tương tác có suy giảm theo thời gian.
- **Kết quả thực nghiệm:**
  - Precision@5: **0.4286** | Precision@10: **0.3000**
  - Recall@10: **0.7857**
  - MAP@10: **0.6548**

### Module 4: NLP Parse Query (Phân tích tìm kiếm tự nhiên)
- **Endpoints:**
  - `POST /ai/nlp/parse-query`: Phân tích câu tiếng Việt tự nhiên thành bộ lọc tìm kiếm chuẩn xác.
- **Đặc điểm xử lý:**
  - Xử lý phương ngữ và viết tắt phổ biến: *"q7"*, *"bthanh"*, *"3tr"*, *"dưới 4 triệu"*, *"25m2"*, *"có máy lạnh gác lửng"*.
  - Tương thích kép: Trả về cả object lồng `filters` và các trường phẳng khớp trực tiếp `ParsedQueryResponse` phía Java Spring Boot.

### Module 5: Chatbot tư vấn phòng trọ thông minh
- **Endpoints:**
  - `POST /ai/chatbot/respond`: Xử lý phản hồi đa lượt (multi-turn conversation) theo ngữ cảnh phòng đang xem hoặc khu vực quan tâm.
  - `GET /ai/chatbot/history/{session_id}`: Xem lại lịch sử trò chuyện của phiên.
- **Đặc điểm:**
  - Phân loại ý định người dùng (Hỏi chính sách thú cưng, giá điện nước/dịch vụ, tìm phòng theo khu vực/ngân sách, tư vấn thủ tục hợp đồng/đặt cọc).
  - Tự động gợi ý các phòng trọ phù hợp ngay trong câu trả lời nếu người dùng có nhu cầu tìm kiếm.

### Module 6: Price Prediction & Trend Analysis (Dự đoán giá & xu hướng thị trường)
- **Endpoints:**
  - `GET /ai/price-prediction?district=Quận 7&room_type=phòng trọ`: Dự đoán giá thuê trung bình tháng kế tiếp kèm khoảng giá tham khảo và xu hướng (`increasing`, `decreasing`, `stable`). Trường `confidence_interval` được giữ để tương thích API, không phải cam kết độ phủ 95%.
  - `GET /ai/price-prediction/market-overview`: Báo cáo tổng quan giá sàn, giá trần, giá trung bình theo m² và xu hướng trên 11 quận trọng điểm tại TP.HCM.
- **Mô hình & Dữ liệu huấn luyện:**
  - Dataset tổng hợp 24 tháng (11/2024–10/2026), mô phỏng mùa vụ; không phải dữ liệu giao dịch thực.
  - Gradient Boosting Regressor dùng quận, loại phòng, tháng, cờ mùa vụ, giá tháng trước và tỷ lệ thay đổi giữa hai tháng trước. Chia tập theo mốc tháng chung cho mọi chuỗi.
- **Kết quả thực nghiệm:**
  - Xem [báo cáo đánh giá](reports/evaluation_summary.md), bao gồm đối chứng giá tháng trước, backtest, độ phủ khoảng dự báo và sai số theo từng quận/loại phòng/tháng. Các số cũ từ cách chia dòng không còn được sử dụng.

---

## 6. Lệnh huấn luyện lại mô hình (Retrain Scripts)

Khi có thêm dữ liệu mới từ Backend, có thể chạy lại các script huấn luyện:

**Lưu ý:** hai script fraud/price dưới đây mặc định chỉ huấn luyện trong bộ nhớ để đánh giá và ghi báo cáo. Muốn thay artifact phục vụ API cần truyền `--export-models`, sau đó khởi động lại AI service. Không tự động đưa kết quả đánh giá vào bản đang chạy.

```bash
# Huấn luyện mô hình phát hiện gian lận:
python -m app.ml.train_fraud_detection

# Huấn luyện mô hình gợi ý phòng trọ:
python -m app.ml.train_recommendation

# Huấn luyện mô hình dự đoán xu hướng giá:
python -m app.ml.train_price_prediction
```

## 7. Quy trình đánh giá hai mô hình

Từ thư mục `ai-service`, chạy một lệnh:

```powershell
.\venv\Scripts\python.exe -m app.ml.evaluate_models
```

Kết quả trong `reports/`:

- `evaluation_summary.md`: bảng so sánh và giới hạn kết luận để tham khảo khi viết báo cáo đồ án.
- `fraud_evaluation.json`, `price_evaluation.json`: tham số, seed 42, phiên bản thư viện, SHA-256 dữ liệu/mã nguồn, các tập và chỉ số chi tiết.
- `*_splits.csv`: phân tập của từng mẫu; `*_predictions.csv`: dự đoán trên tập giữ lại để tính lại chỉ số.

**Fraud:** `StratifiedGroupKFold` 5 phần, lấy 3 phần train, 1 validation, 1 test. Tỷ lệ xấp xỉ 60/20/20 vì không được phá nhóm nội dung. Bản gốc và bản sao tổng hợp cùng nhóm, tránh lộ nội dung giữa các tập. Chỉ train được dùng để tính thống kê giá của tin có nhãn hợp lệ, fit TF-IDF và tạo corpus đối chiếu. Ngưỡng cảnh báo giữ nguyên 0,35 của API; không chọn ngưỡng theo test. So sánh dự đoán luôn hợp lệ, bộ luật không Isolation Forest, Isolation Forest riêng và toàn luồng API bằng precision, recall, F1, balanced accuracy, ROC-AUC, average precision và ma trận TN/FP/FN/TP. Nhãn tổng hợp có thể lệch thực tế; template giống nhau đang gây nhiều cảnh báo nhầm. Vì giữ nguyên nhóm, nguồn của các bản sao trong test không có trong corpus train; đây là kiểm tra nội dung chưa thấy, không đo riêng khả năng phát hiện bản sao của một nguồn đã biết.

**Price:** tạo lag trong từng cặp quận/loại phòng; kiểm tra tháng liên tiếp và không trùng dòng. Chia theo 60%/20%/20% số tháng mục tiêu, mọi chuỗi dùng cùng mốc. Encoder chỉ lấy danh mục train. Backtest mở rộng 3 cửa sổ trong train; calibration dùng để ước lượng phân vị sai số tuyệt đối có hiệu chỉnh kích thước mẫu. Test cuối không dùng fit hoặc hiệu chỉnh. Đánh giá dự báo một tháng với lag đã quan sát, mô hình cố định, làm tròn 50.000đ như API; đối chứng giữ nguyên giá tháng trước. Báo cáo MAE/RMSE (VND), MAPE (%), R², độ phủ và độ rộng khoảng dự báo. Không suy ra chất lượng dự báo nhiều tháng hoặc chất lượng dữ liệu thực từ kết quả này. API cũ đang ước lượng lag khi thiếu lịch sử, nên không đồng nhất kết quả benchmark với toàn luồng giá đang phục vụ.

Kiểm thử các ràng buộc chia tập, tiền xử lý, lag và hiệu chỉnh:

```powershell
.\venv\Scripts\python.exe -m pytest tests/test_model_evaluation.py tests/test_fraud.py tests/test_price_prediction.py -q
```

Tài liệu phương pháp: [scikit-learn về tránh rò rỉ dữ liệu](https://scikit-learn.org/1.5/common_pitfalls.html#data-leakage), [StratifiedGroupKFold](https://scikit-learn.org/1.5/modules/generated/sklearn.model_selection.StratifiedGroupKFold.html), [TimeSeriesSplit](https://scikit-learn.org/1.5/modules/generated/sklearn.model_selection.TimeSeriesSplit.html). Cần đánh giá tiếp trên dữ liệu thực có nguồn, thời gian thu thập và nhãn được kiểm duyệt độc lập trước khi kết luận hiệu quả triển khai.

## Gợi ý phòng từ dữ liệu đang hoạt động

Backend gửi danh sách phòng `APPROVED` và đặc trưng các phòng yêu thích của tài khoản hiện tại qua `/ai/recommendation/personalized`. Luồng web dùng danh sách này trực tiếp, không trộn ID phòng tổng hợp trong các artifact cũ và không cần chạy lại script đồng bộ sau khi thêm phòng.

- Có yêu thích: tạo vector sở thích từ khu vực, giá, diện tích, tiện ích; xếp hạng theo cosine similarity, kèm lý do đề xuất.
- Chưa có sở thích: trả phòng còn trống với nhãn `cold_start_available`; không tuyên bố đã cá nhân hóa.
- Phòng đã lưu, đã thuê hoặc đang giữ chỗ không được đề xuất như phòng còn trống. Điểm tương đồng không phải xác suất thuê thành công.
- Trang chủ có nút **Làm mới gợi ý** sau khi thay đổi yêu thích. Luồng GET hiện dùng yêu thích đã lưu; ngữ cảnh đã xem chỉ được dùng khi truyền qua endpoint personalized.

Khởi động từ thư mục `ai-service` (cần backend và frontend chạy riêng):

```powershell
.\venv\Scripts\python.exe -m uvicorn app.main:app --host 127.0.0.1 --port 8000
```

Lần đầu trên máy mới: tạo venv bằng `python -m venv venv`, rồi cài `venv\Scripts\python.exe -m pip install -r requirements.txt`. Backend và AI service phải có cùng khóa nội bộ trong cấu hình môi trường.

Kiểm tra riêng luồng live: `venv\Scripts\python.exe -m pytest tests/test_live_recommendation.py -q`.

## Căn cứ kiểm duyệt tin đăng

`fraud/check-listing` trả `details.analysis_version = 3` với các căn cứ định lượng:

- `price_analysis`: giá tin, diện tích, giá/m², trung vị/m² của quận, số mẫu, giá tham chiếu theo cùng diện tích, khoảng tứ phân vị Q1–Q3 quy về diện tích đó và chênh lệch VND/%. Giá tham chiếu = trung vị giá/m² × diện tích, không phải giá trung bình của toàn bộ phòng khác diện tích.
- `duplicate_analysis`: có thực sự đối chiếu hay không, số mẫu, nguồn và mức cosine similarity cao nhất. Không có mô hình/corpus được ghi nhận là chưa đối chiếu, không gán tương đồng 0%.
- `keyword_analysis`, `listing_quality`: các quy tắc cụm từ khớp, độ dài mô tả, số URL ảnh và việc cung cấp địa chỉ. Những trường này không chứng minh ảnh thật hoặc địa chỉ đúng.
- `score_breakdown`: trọng số 45%/35%/20%, điểm theo trọng số, phần điều chỉnh/làm tròn; mức tối thiểu 0,35 khi một thành phần đạt 0,55 và 0,72 khi đạt 0,75. Ngưỡng tổng: dưới 35 ít dấu hiệu, 35–64 cần kiểm tra, từ 65 ưu tiên xác minh. Điểm cao nghĩa là cần kiểm tra thêm, không phải xác suất gian lận hoặc chất lượng tin.
- `recommended_actions`, `limitations`: các bước quản trị viên cần kiểm tra và giới hạn dữ liệu.

Artifact giá đang đi kèm dự án được tạo từ dữ liệu mô phỏng; UI ghi rõ nguồn này, không mô tả như khảo sát giá thị trường thực tế. Không tạo ngày thu thập nếu metadata không có. Quận chưa có dữ liệu trả `reference_available = false`, không so sánh với giá 200.000đ/m² mặc định để kết luận rẻ/đắt. Việc thiếu dữ liệu được nêu trong căn cứ, không tự duyệt hoặc tự từ chối tin.

Backend gửi địa chỉ và danh sách URL ảnh thực của tin, lưu nguyên bản báo cáo trong snapshot kiểm duyệt. UI quản trị và tiền kiểm khi đăng tin dùng cùng báo cáo. Với snapshot cũ, chọn **Đánh giá lại bằng AI** để tạo báo cáo mới; không suy diễn bổ sung số liệu cho các đánh giá cũ.

Kiểm thử: `venv\Scripts\python.exe -m pytest tests/test_fraud_evidence.py tests/test_fraud.py tests/test_model_evaluation.py -q`.

Quy tắc phiên bản 3: giá thấp hơn ít nhất 20%/35%/55% hoặc cao hơn ít nhất 20%/50%/150% nhận lần lượt 0,25/0,55/0,85 điểm thành phần; Isolation Forest có thể tăng điểm này. Nội dung giống từ 75% nhận 0,35, từ 88% nhận 0,65; tương đồng đơn lẻ không bị quy thành mức cao. Cụm từ đặt cọc đáng chú ý nhận 0,85. Không gắn cảnh báo chỉ vì có cả “cọc 1 tháng” và “Zalo”; bỏ một số lời phủ định phổ biến trước khi đối chiếu. Quy tắc ngôn ngữ vẫn có giới hạn, cần quản trị viên đọc nội dung thực tế.

## Chatbot tư vấn chi phí và thông tin phòng

- Bot tách riêng câu hỏi điện, nước, giá thuê/phí, thú cưng, tiện ích, vị trí và luồng hợp đồng. Câu chào kèm câu hỏi không làm mất ý định chính. Đây là bộ định tuyến theo quy tắc và tri thức có nguồn; không tự tra web hoặc tự cập nhật biểu giá trong từng lượt chat.
- `data/electricity_tariff.json` lưu các bậc điện sinh hoạt, ngày áp dụng, ngày đối chiếu, hạn rà soát và URL nguồn EVN/Cổng Chính phủ. Cần kiểm tra nguồn trước khi sửa bảng và cập nhật cả ngày xác minh/hạn rà soát. Qua hạn này bot cảnh báo chưa xác nhận giá hiện hành và không tự tính theo bảng như giá hiện hành. Hóa đơn trước thời điểm áp dụng cũng không bị tính bằng bảng mới.
- Ước tính điện sinh hoạt dùng lũy tiến cho một hộ đủ định mức, đủ tháng, chưa gồm VAT; bot nêu giả định này. Đơn giá chủ trọ do người dùng cung cấp được tính riêng, không khẳng định mức thu hợp pháp. Không tạo giá điện riêng cho từng quận hoặc giá nước địa phương khi chưa có nguồn. Công tơ phụ không được hiểu như hợp đồng điện riêng.
- Ví dụ hội thoại: “Giá điện Quận 7 khác Bình Thạnh không?”, “150 kWh, chủ nhà thu 3.500đ/số”, tiếp theo “Còn 200 số thì sao?”. Đơn giá được nhớ trong cùng ngữ cảnh và bỏ khi đổi phòng/khu vực/chủ đề hoặc tạo phiên mới. Câu hỏi kèm chỉ số cũ/mới cũng được tính khi hợp lệ.
- Backend cấp snapshot phòng còn trống và thông tin phòng đang xem sau khi kiểm tra quyền truy cập. UUID giữ nguyên; dữ liệu phòng/snapshot do client gửi không được tin cậy. Bot không dùng catalog phòng mô phỏng để tạo thẻ gợi ý và không suy diễn điện, nước, tiện ích hoặc chính sách thú cưng chưa được ghi nhận.
- API trả thêm `sources`, `follow_up_questions`, `entities`. Widget hiển thị nguồn/ngày đối chiếu, câu hỏi tiếp nối, và đọc từ đầu phản hồi dài. Làm mới tạo session ID mới; phản hồi cũ đang chờ không được thêm vào phiên mới. Session được tách theo tài khoản phía backend, giới hạn lịch sử 20 tin, tối đa 1.000 phiên và hết hạn sau 2 giờ không hoạt động trong AI service.

Kiểm thử: `venv\Scripts\python.exe -m pytest tests/test_chatbot_answers.py tests/test_chatbot.py tests/test_nlp.py -q`.

UI dùng chung bản tóm tắt cho trang đăng tin và quản trị: kết luận, điểm cảnh báo, số nhóm đã kiểm tra, việc cần xác minh; chi tiết công thức được thu gọn. Khi thiếu giá tham chiếu hoặc kho đối chiếu và chưa có cảnh báo đáng chú ý, hiển thị “Chưa đủ dữ liệu” thay cho điểm thấp dễ gây hiểu nhầm. Snapshot cũ giữ nguyên dữ kiện và yêu cầu đánh giá lại, không áp dụng công thức mới lên điểm cũ.
