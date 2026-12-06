# Kết quả đánh giá hai mô hình SmartRental

Dữ liệu hiện tại là **dữ liệu tổng hợp (synthetic)**. Các số dưới đây không chứng minh hiệu quả trên tin đăng hay giao dịch thực tế.

## Phát hiện dấu hiệu gian lận

Chia nhóm nội dung train/validation/test khoảng 60/20/20; bản gốc và bản sao tổng hợp ở cùng tập. Thống kê quận, TF-IDF và corpus chỉ dùng train. Ngưỡng API cố định 0,35, không tối ưu trên test.

| Phương pháp | Precision | Recall | F1 | ROC-AUC | Average precision |
|---|---:|---:|---:|---:|---:|
| majority_normal | 0.0000 | 0.0000 | 0.0000 | 0.5000 | 0.0928 |
| rules_only | 0.1589 | 0.7727 | 0.2636 | 0.8291 | 0.7972 |
| isolation_forest | 0.4483 | 0.5909 | 0.5098 | 0.7752 | 0.6654 |
| served_hybrid | 0.1589 | 0.7727 | 0.2636 | 0.8282 | 0.7972 |

Ma trận nhầm lẫn của luồng API: TN=125, FP=90, FN=5, TP=17.

Bộ luật và hybrid dùng chung corpus/thống kê. Xem `hybrid_by_type` để kiểm tra tỷ lệ cảnh báo trên tin hợp lệ và từng loại dấu hiệu. Nguồn bản sao trong test không nằm trong corpus train; template tổng hợp có thể gây nhiều cảnh báo nhầm.

## Dự báo giá thuê

Chia theo mốc tháng chung cho mọi quận/loại phòng; dự báo một tháng với giá trễ đã quan sát. Encoder chỉ học danh mục train. Ba cửa sổ backtest mở rộng nằm hoàn toàn trong train. Mô hình cố định khi chấm calibration/test.

| Tập | Từ tháng | Đến tháng | Số mẫu |
|---|---|---|---:|
| train | 2025-01-01 | 2026-01-01 | 429 |
| calibration | 2026-02-01 | 2026-05-01 | 132 |
| test | 2026-06-01 | 2026-10-01 | 165 |

| Phương pháp | MAE (VND) | RMSE (VND) | MAPE (%) | R² |
|---|---:|---:|---:|---:|
| gradient_boosting | 105,091 | 150,719 | 1.42 | 0.9967 |
| previous_month | 161,636 | 200,095 | 2.22 | 0.9942 |

Khoảng dự báo hiệu chỉnh từ calibration: bán kính 270,000 VND, độ phủ mục tiêu 95%, độ phủ thực nghiệm trên test **93.33%**.

Chuỗi thời gian có phụ thuộc và có thể thay đổi phân phối nên không bảo đảm độ phủ 95%. Không gọi đây là khoảng tin cậy cho giá trung bình. Xem JSON để biết kết quả từng fold, quận, loại phòng và tháng.

## Tái lập và phạm vi kết luận

Chạy từ `ai-service`: `venv\Scripts\python.exe -m app.ml.evaluate_models`.

JSON lưu SHA-256 dataset, seed, phiên bản thư viện, tham số và mốc chia tập; CSV lưu phân tập và dự đoán để tính lại chỉ số. Lệnh đánh giá không thay các artifact đang phục vụ ứng dụng.

Cần thu thập dữ liệu thực có nguồn, thời gian và nhãn được kiểm duyệt để đánh giá ngoài mẫu. Không dùng nhãn do mô hình tự sinh làm ground truth. Số liệu của luồng giá API cũ dùng giá trễ ước lượng không được đánh đồng với benchmark có lịch sử quan sát.
