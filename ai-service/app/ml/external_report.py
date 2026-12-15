"""Vietnamese report for the offline protocol. All measurements come from run records."""


def number(value):
    return f"{value:,.0f}".replace(",", ".")


def percent(value):
    return f"{value:.2%}".replace(".", ",")


def score(correct, total):
    return f"{number(correct)}/{number(total)} ({percent(correct / total)})" if total else "Không đủ dữ liệu"


def search_line(label, metrics):
    chat = metrics["chat"]
    return f"| {label} | {score(metrics['correct'], metrics['n'])} | {score(chat['correct'], chat['n'])} |"


def price_line(label, metrics):
    return (f"| {label} | {metrics['n']} | {number(metrics['mae_vnd'])} | {number(metrics['rmse_vnd'])} | "
            f"{percent(metrics['mape_percent'] / 100)} | {metrics['r2']:.3f} |")


def render(report, first):
    source = report["metadata"]["sources"]
    rooms, history = report["rooms"], report["history"]
    splits, excluded = rooms["splits"], rooms["excluded"]
    test = report["test"]
    location, chat = test["title_location"], test["chat"]
    duplicates, ranking, price = (report[name] for name in ("duplicates", "ranking", "price"))
    dup = duplicates["duplicate_module"]
    (_, fp), (fn, _) = dup["confusion_matrix"]
    methods = ranking["metrics_at_5"]
    transfer = price["transfer"]
    lo, hi = ranking["paired_bootstrap_95"]
    before, primary = first["before"], first["primary"]
    numeric_lines = []
    for key, label in [("price", "Giá thuê"), ("area", "Diện tích")]:
        for version, results in [("Trước sửa", before["test"]), ("Hiện tại", test)]:
            m = results["title_numbers"][key]
            numeric_lines.append(f"| {label} | {version} | {score(m['predicted'], location['n'])} | "
                                 f"{score(m['correct'], m['predicted'])} | {number(m['ranges'])} |")
    rank_lines = []
    for key, label in [("random", "Ngẫu nhiên"), ("district_price", "Cùng quận rồi gần giá nhất"),
                       ("content_based", "Gợi ý theo nội dung của SmartRental")]:
        m = methods[key]
        rank_lines.append(f"| {label} | {percent(m['precision'])} | {percent(m['hit'])} | {m['ndcg']:.4f} |")

    return f"""# SmartRental · Đánh giá trên dữ liệu ngoài dự án

## Phạm vi kết luận

**Tin đăng thực** cho phép đối chiếu khu vực trong tiêu đề và dự báo giá chào thuê. Câu tìm phòng, tiện ích trong kịch bản chat và sở thích người thuê được mô phỏng. Hai nguồn thiếu nhãn gian lận đã xác minh, nhật ký truy vấn và hành vi chọn phòng của người dùng. Mỗi phép đo dưới đây có mẫu số và giới hạn riêng.

| Nguồn | Ban đầu | Giữ lại | Mục đích |
|---|---:|---:|---|
| [Nhà Tốt TP.HCM, bản {source['rooms']['version']}]({source['rooms']['url']}) | {number(rooms['input'])} | {number(rooms['retained'])} | Khu vực, danh sách phòng, tin trùng |
| [Vietnam House Rent, bản {source['history']['version']}, hcm.csv]({source['history']['url']}) | {number(history['input'])} | {number(history['retained'])} | Giá chào thuê theo tháng |

Cả hai nguồn chỉ giữ phòng từ 8 đến 150 m², giá từ 500.000 đến 30.000.000 đồng/tháng và khu vực nhận diện được. Dữ liệu Nhà Tốt được thu thập từ {rooms['collection_dates'][0]} đến {rooms['collection_dates'][-1]}. Đã loại {excluded['invalid']} dòng thiếu hoặc ngoài phạm vi, {excluded['same_post']} URL trùng và {excluded['training_match']} tin khớp dữ liệu mẫu trong dự án theo tiêu đề hoặc mô tả được đối chiếu.

Các tin có chung hồ sơ người đăng, tiêu đề hoặc mô tả giống nhau sau chuẩn hóa thuộc cùng nhóm, kể cả khi liên kết qua tin trung gian. Mã băm chia {number(rooms['groups'])} nhóm thành {number(splits['dev']['n'])} tin phát triển, {number(splits['history']['n'])} tin tạo hồ sơ và **{number(splits['test']['n'])} tin kiểm tra**. Cách chia này vẫn có thể bỏ sót tin viết lại hoặc người có nhiều tài khoản.

## 1. Đối chiếu tiêu đề thật với dữ liệu người đăng đã nhập

Dùng quận, huyện hoặc thành phố trong trường địa chỉ làm nhãn tham chiếu. Bộ phân tích chỉ nhận tiêu đề đã loại chuỗi liên hệ. So sánh khu vực đầu tiên được nhận diện.

| Phép đo | Kết quả |
|---|---:|
| Tiêu đề có dự đoán khu vực trên toàn tập | {score(location['predicted'], location['n'])} |
| Đúng địa chỉ trong số tiêu đề có dự đoán | {score(location['correct'], location['predicted'])} |
| Đúng địa chỉ trên toàn tập, gồm trường hợp bỏ trống | {score(location['correct'], location['n'])} |
| Đúng khi tiêu đề ghi rõ khu vực của địa chỉ | {score(location['explicit_correct'], location['explicit'])} |

Nhóm ghi rõ khu vực được xác định bằng tên không dấu hoặc cách viết Q.7, Quận 7 và tương tự. Tiêu đề có thể bỏ qua địa điểm hoặc nhắc đến quận lân cận. Kết quả theo từng khu vực nằm trong `test.title_location.by_district` ở [metrics.json](metrics.json).

### Giá và diện tích trên cùng tập tiêu đề

| Trường | Phiên bản | Đọc được một giá trị trên toàn tập | Khớp trong số đọc được một giá trị | Khoảng hai cận bỏ qua |
|---|---|---:|---:|---:|
{chr(10).join(numeric_lines)}

Phép đối chiếu bổ sung này dùng lại bộ phân tích trước và sau sửa, lấy giá hoặc diện tích duy nhất đọc được từ tiêu đề và so với trường tương ứng của tin. Tính khớp khi bằng nhau đến đơn vị đồng hoặc m² theo dữ liệu gốc, không phân biệt cận trên và cận dưới. Tiêu đề có thể ghi giá khuyến mãi, nhiều mức giá hoặc mô tả nhiều phòng. Tỷ lệ khớp có điều kiện không đo được bao nhiêu thông tin có trong tiêu đề đã bị bỏ sót.

## 2. Tìm phòng và chatbot

Tập phát triển có 8 mẫu diễn đạt. Tập kiểm tra có 12 mẫu diễn đạt khác, mỗi mẫu gồm 12 khu vực × 20 biến thể. Nhãn được sinh trước khi gọi bộ phân tích. Các câu lặp cấu trúc, nên tỷ lệ này chỉ mô tả phạm vi kịch bản đã thử.

| Phiên bản | Khớp mọi điều kiện tìm kiếm | Chat đúng ý định và danh sách theo thứ tự |
|---|---:|---:|
{search_line("Trước khi sửa", before["test"])}
{search_line("Chấm lần đầu sau khi sửa giá và diện tích", primary["test"])}
{search_line("Chạy lại trên cùng bộ câu sau khi sửa chatbot", test)}

Ở lần chấm đầu, cả {primary["chat_errors_by_family"]["area_range"]} lỗi chat thuộc mẫu “Cho mình xem phòng rộng …”. Chatbot hiểu nhầm thành hẹn xem trực tiếp. **Kết quả chạy lại là kiểm thử hồi quy** vì lỗi đã được dùng để chỉnh cách phân loại. Xem [số liệu hai phiên bản ban đầu](first_pass.json) và [kết quả từng câu hiện tại](search.csv).

Điều kiện gồm tập khu vực, hai cận giá, hai cận diện tích và tiện ích bắt buộc, loại trừ, tùy chọn hoặc thay thế. Chọn mỗi câu thứ năm theo từng mẫu để thử chat trong phiên mới với 64 tin ngẫu nhiên và tối đa 24 tin cùng khu vực, loại trùng theo mã. Giá, diện tích và khu vực lấy từ tin thật. Tiện ích được gán ngẫu nhiên theo hạt giống cố định. Đáp án lấy tối đa ba phòng đủ điều kiện theo giá tăng dần rồi theo mã. Mã trong hai cột top 3 là vị trí tính từ 0 trong danh sách ứng viên.

Lần chạy hiện tại đúng {score(chat['correct_nonempty'], chat['nonempty'])} ở lượt có phòng phù hợp. Có {chat['empty_wrong']} lượt trả phòng khi đáp án rỗng trên {chat['n'] - chat['nonempty']} lượt không có kết quả. Phép đo chỉ xét tìm phòng một lượt qua dịch vụ Python.

## 3. Gợi ý phòng

Mỗi hồ sơ trong {ranking['profiles']} hồ sơ mô phỏng có một phòng yêu thích từ tập riêng và {ranking['per_profile']} ứng viên lấy từ {number(ranking['pool'])} tin kiểm tra sau loại trùng nội dung. Quy ước phù hợp khi cùng khu vực, lệch giá tối đa 20% và lệch diện tích tối đa 25%. Giữ cả {ranking['without_match']} hồ sơ thiếu ứng viên phù hợp và chấm 0 cho các hồ sơ đó.

| Cách xếp hạng | Precision@5 | Hit@5 | NDCG@5 |
|---|---:|---:|---:|
{chr(10).join(rank_lines)}

Precision đo tỷ lệ phòng phù hợp trong năm vị trí đầu. Hit đo tỷ lệ hồ sơ nhận được ít nhất một phòng phù hợp. NDCG ưu tiên kết quả đúng ở vị trí cao. Chênh lệch NDCG giữa SmartRental và cách chọn theo quận, giá là **{ranking['ndcg_delta_vs_district_price']:+.4f}**. Khoảng bootstrap 95% từ 2.000 lần lấy mẫu lại theo cặp hồ sơ là [{lo:+.4f}, {hi:+.4f}]. Quy ước phù hợp ưu tiên quận và giá. Khoảng này chỉ phản ánh biến thiên giữa hồ sơ mô phỏng trên cùng kho tin. [Chi tiết từng hồ sơ](ranking.csv).

## 4. Phát hiện nội dung đăng lại

Tạo {duplicates['unique_pairs']} cặp thử từ tin có URL khác nhau và trùng mô tả đã chuẩn hóa dài ít nhất 120 ký tự. Mỗi tin được thử hai lần với bốn tin tham chiếu, một lần có bản trùng và một lần chỉ có mô tả khác cùng khu vực. Điểm trùng dương tương ứng độ tương đồng từ 0,75.

| Cách phát hiện | Precision | Recall | F1 |
|---|---:|---:|---:|
| Trùng tiêu đề | {percent(duplicates['title_only']['precision'])} | {percent(duplicates['title_only']['recall'])} | {percent(duplicates['title_only']['f1'])} |
| Bộ so trùng của SmartRental | {percent(dup['precision'])} | {percent(dup['recall'])} | {percent(dup['f1'])} |

Bộ so trùng có {fp} cảnh báo dư và bỏ sót {fn} trường hợp theo quy ước. Đây là nhãn suy ra từ nội dung, với tỷ lệ dương 50% do thiết kế. **Chưa có cơ sở tính độ chính xác phát hiện lừa đảo.** Xem [từng lượt đối chiếu](duplicates.csv).

## 5. Dự báo giá chào thuê tháng kế tiếp

Giữ lần đăng đầu theo tiêu đề và địa chỉ. Bỏ tháng 08/2022 chưa đủ dữ liệu. Mỗi dòng là giá trung bình một khu vực trong một tháng. Chỉ chấm khi tháng cần dự báo và hai tháng liền trước đều có ít nhất 5 tin mỗi tháng. Mô hình mới dùng từ hai đến sáu tháng liền trước, dừng khi gặp tháng thiếu dữ liệu. Nguồn này không tách riêng từng loại phòng.

Huấn luyện riêng hai mô hình trên cùng {price['n_train']} dòng từ {price['train_start'][:7]} đến {price['train_end'][:7]}. Giữ cố định mô hình và dự báo trước một tháng từ {price['test_start'][:7]} đến {price['test_end'][:7]} trên {price['districts']} khu vực, với {number(price['listings_in_targets'])} tin tạo giá mục tiêu. Mỗi dòng khu vực theo tháng có trọng số bằng nhau. MAE, RMSE và MAPE càng nhỏ càng tốt.

| Dự báo theo thời gian | Số dòng | MAE (đ) | RMSE (đ) | MAPE | R² |
|---|---:|---:|---:|---:|---:|
{price_line("Giữ giá tháng trước", price["previous_month"])}
{price_line("Gradient Boosting huấn luyện lại", price["gradient_boosting"])}
{price_line("Trung bình có trọng số điều chỉnh theo mùa", price["seasonal_smoothing"])}

So với giữ giá tháng trước, MAE của mô hình mới chênh **{price['seasonal_smoothing']['mae_vnd'] - price['previous_month']['mae_vnd']:+.0f} đồng**. Cả hai mô hình làm tròn theo bước 50.000 đồng của dịch vụ. Đối chứng dùng giá trung bình tháng trước nguyên gốc.

### Đối chiếu riêng mô hình có sẵn

Giữ nguyên mô hình trong dự án, cấp lịch sử giá đã quan sát tại {transfer['districts']} khu vực được hỗ trợ. Mô hình được huấn luyện trên dữ liệu mô phỏng có mốc thời gian muộn hơn tập này. Kết quả chỉ đánh giá khả năng áp dụng sang nguồn khác. Giá chào thuê lịch sử có thể khác giá ký hợp đồng và giá thị trường hiện tại.

| Áp dụng sang nguồn khác | Số dòng | MAE (đ) | RMSE (đ) | MAPE | R² |
|---|---:|---:|---:|---:|---:|
{price_line("Giữ giá tháng trước", transfer["previous_month"])}
{price_line("Mô hình lưu trong dự án", transfer["frozen_model"])}

[Giá và dự báo theo khu vực, tháng](prices.csv). Cột `frozen_prediction` để trống ở khu vực ngoài phạm vi của mô hình có sẵn.

## Tái lập

Từ thư mục `ai-service`, chạy `python -m app.ml.evaluate_external --download` lần đầu, sau đó chạy `python -m app.ml.evaluate_external` để dùng bộ nhớ đệm. Dùng `--dev` khi chỉnh bộ phân tích. [Tệp chỉ số](metrics.json) lưu phiên bản thư viện, hạt giống, SHA-256 của dữ liệu, mã nguồn và mô hình. Các bảng kết quả không chứa nội dung tin, URL người đăng hay thông tin liên hệ.
"""
