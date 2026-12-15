"""Run both reproducible benchmarks without replacing live model artifacts."""
import argparse
from pathlib import Path

from app.ml.evaluation import REPORTS_DIR
from app.ml.train_fraud_detection import train_and_evaluate as evaluate_fraud
from app.ml.train_price_prediction import train_and_evaluate as evaluate_price


def main(reports_dir=REPORTS_DIR):
    reports_dir = Path(reports_dir)
    fraud = evaluate_fraud(reports_dir=reports_dir)
    price = evaluate_price(reports_dir=reports_dir)
    lines = [
        "# Kết quả đánh giá hai mô hình SmartRental", "",
        "Dữ liệu hiện tại là **dữ liệu tổng hợp (synthetic)**. Các số dưới đây không chứng minh hiệu quả trên tin đăng hay giao dịch thực tế.", "",
        "## Phát hiện dấu hiệu gian lận", "",
        "Chia nhóm nội dung train/validation/test khoảng 60/20/20; bản gốc và bản sao tổng hợp ở cùng tập. Thống kê quận, TF-IDF và corpus chỉ dùng train. Ngưỡng API cố định 0,35, không tối ưu trên test.", "",
        "| Phương pháp | Precision | Recall | F1 | ROC-AUC | Average precision |",
        "|---|---:|---:|---:|---:|---:|",
    ]
    for name in ["majority_normal", "rules_only", "isolation_forest", "served_hybrid"]:
        m = fraud["results"]["test"][name]
        lines.append(f"| {name} | {m['precision']:.4f} | {m['recall']:.4f} | {m['f1']:.4f} | {m['roc_auc']:.4f} | {m['average_precision']:.4f} |")
    m = fraud["results"]["test"]["served_hybrid"]
    tn_fp, fn_tp = m["confusion_matrix"]
    lines += ["", f"Ma trận nhầm lẫn của luồng API: TN={tn_fp[0]}, FP={tn_fp[1]}, FN={fn_tp[0]}, TP={fn_tp[1]}.",
              "", "Bộ luật và hybrid dùng chung corpus/thống kê. Xem `hybrid_by_type` để kiểm tra tỷ lệ cảnh báo trên tin hợp lệ và từng loại dấu hiệu. Nguồn bản sao trong test không nằm trong corpus train; template tổng hợp có thể gây nhiều cảnh báo nhầm.",
              "", "## Dự báo giá thuê", "",
              "Tất cả khu vực và loại phòng dùng chung mốc chia theo tháng. Mô hình mới dự báo trước một tháng từ tối đa sáu tháng liền trước của cùng nhóm phòng. Ba lần đánh giá cuốn chiếu chỉ dùng các tháng thuộc tập huấn luyện. Tham số được giữ nguyên khi hiệu chỉnh khoảng giá và đánh giá cuối.", "",
              "| Tập | Từ tháng | Đến tháng | Số mẫu |", "|---|---|---|---:|"]
    for name in ["train", "calibration", "test"]:
        split = price["splits"][name]
        lines.append(f"| {name} | {split['start']} | {split['end']} | {split['n']} |")
    lines += ["", "| Phương pháp | MAE (VND) | RMSE (VND) | MAPE (%) | R² |", "|---|---:|---:|---:|---:|"]
    for name, m in price["test"].items():
        lines.append(f"| {name} | {m['mae_vnd']:,.0f} | {m['rmse_vnd']:,.0f} | {m['mape_percent']:.2f} | {m['r2']:.4f} |")
    lines += ["", "### Dự báo khi thiếu dữ liệu các tháng gần nhất", "",
              "Mỗi lần dự báo chỉ dùng giá có sẵn tại thời điểm bắt đầu. Mô hình tính tiếp các tháng còn thiếu theo mức thay đổi đã học. Sai số và khoảng tham khảo được tính riêng cho từng khoảng thời gian trên dữ liệu mô phỏng.", "",
              "| Số tháng dự báo trước | Số mẫu hiệu chỉnh | Số mẫu đánh giá | Sai số tuyệt đối trung bình (đồng) |",
              "|---:|---:|---:|---:|"]
    for horizon, result in price["multi_month_forecasts"].items():
        if "test" in result:
            stats = result["test"]
            lines.append(f"| {horizon} | {result['calibration_n']} | {stats['n']} | {stats['mae_vnd']:,.0f} |")
    interval = price["prediction_interval"]
    lines += ["", f"Khi dự báo trước một tháng, khoảng tham khảo bằng giá dự báo cộng trừ {interval['relative_radius'] * 100:.2f}%, làm tròn hai đầu ra ngoài theo bước 50.000 đồng. Trên tập mô phỏng giữ lại, **{interval['test_empirical_coverage'] * 100:.2f}%** giá quan sát nằm trong khoảng này.",
              "", "Chuỗi thời gian có phụ thuộc và có thể thay đổi phân phối nên không bảo đảm độ phủ 95%. Không gọi đây là khoảng tin cậy cho giá trung bình. Xem JSON để biết kết quả từng fold, quận, loại phòng và tháng.",
              "", "## Tái lập và phạm vi kết luận", "",
              "Chạy từ `ai-service`: `venv\\Scripts\\python.exe -m app.ml.evaluate_models`.",
              "", "JSON lưu SHA-256 dataset, seed, phiên bản thư viện, tham số và mốc chia tập; CSV lưu phân tập và dự đoán để tính lại chỉ số. Lệnh đánh giá không thay các artifact đang phục vụ ứng dụng.",
              "", "Cần thu thập dữ liệu thực có nguồn, thời gian và nhãn được kiểm duyệt để đánh giá ngoài mẫu. Không dùng nhãn do mô hình tự sinh làm ground truth. Số liệu của luồng giá API cũ dùng giá trễ ước lượng không được đánh đồng với benchmark có lịch sử quan sát.", ""]
    (reports_dir / "evaluation_summary.md").write_text("\n".join(lines), encoding="utf-8")
    print(f"Reports: {reports_dir}")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--reports-dir", type=Path, default=REPORTS_DIR)
    main(parser.parse_args().reports_dir)
