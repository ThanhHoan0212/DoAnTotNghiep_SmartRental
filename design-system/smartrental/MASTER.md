# SmartRental — Quy chuẩn giao diện web

## Phạm vi

React 19, TypeScript, CSS và Lucide. Giữ nghiệp vụ và màu xanh `#216c4d` hiện có. Tập trung tìm phòng, lưu tin, liên hệ và quản lý việc thuê; không thêm dữ liệu, lời chứng thực hoặc số liệu quảng cáo không có căn cứ.

## Cơ sở rà soát

Đã dùng skill `.agents/skills/ui-ux-pro-max/SKILL.md` và tìm kiếm cục bộ:

- `property rental real estate --design-system`: tham khảo phân cấp tìm kiếm và hình ảnh phòng. Điều chỉnh đề xuất về màu sắc/phong cách theo giao diện xanh hiện có của dự án; không áp dụng nguyên mẫu có sẵn.
- `Vietnamese sans serif readable --domain typography`: kết quả phù hợp là **Vietnamese Friendly**, hỗ trợ Be Vietnam Pro. Dùng Be Vietnam Pro cho toàn bộ giao diện để thống nhất; font được lưu cục bộ, có `font-display: swap` và giấy phép SIL OFL.
- `responsive reflow mobile forms --domain ux`: bố cục từ điện thoại đến desktop, nhãn rõ ràng và đúng loại ô nhập.
- `mobile input font size zoom --domain ux`: áp dụng kết quả Readable Font Size, chữ nội dung và ô nhập trên điện thoại tối thiểu 16px.
- `keyboard accordion expanded --domain ux`: dùng nút HTML thật, thứ tự Tab và trạng thái mở/đóng.
- `focus not obscured --domain ux`: chừa khoảng cho header cố định và giữ vị trí focus nhìn thấy được.
- `responsive accessible forms keyboard --stack react`: giữ controlled inputs và kiểm thử theo vai trò/nhãn.

Đây là quy chuẩn được điều chỉnh cho dự án, không phải bản sao tự động của kết quả tìm kiếm.

## Token và chữ

Nguồn thực thi: `frontend/src/Interface.css` và `frontend/src/components/Header.css`.

| Vai trò | Giá trị |
| --- | --- |
| Màu chính | `#216c4d` |
| Màu nhấn khi hover | `#174f39` |
| Chữ chính | `#263c30` |
| Chữ phụ | `#5b6d61` |
| Nền | `#f5f7f4` |
| Bề mặt | `#ffffff` |
| Viền | `#dce5dc` |
| Font | Be Vietnam Pro, Segoe UI, Arial, sans-serif |
| Khoảng cách | 4, 8, 12, 16, 24, 32, 48px |
| Điều khiển chính | Cao tối thiểu 44px |
| Nội dung/ô nhập trên điện thoại | 16px |
| Nhãn, thông tin phụ | 12–14px, màu có tương phản với nền |
| Tiêu đề trang | Co giãn 28–36px; hero 32–56px |

Giữ nhãn trạng thái bằng chữ, không chỉ phân biệt bằng màu. Hiển thị đầy đủ thông tin nghiệp vụ và lỗi cần thiết. Cảnh báo dữ liệu mô phỏng hoặc ký/thanh toán thử nghiệm vẫn phải rõ ràng.

## Bố cục

- Điện thoại: lề 16px, danh sách phòng một cột, bộ lọc và biểu mẫu một cột.
- Từ 640px: danh sách và bộ lọc hai cột; ô tìm kiếm và nút nằm cùng hàng.
- Từ 768px: biểu mẫu hai/ba cột theo nhóm thông tin; không bỏ trường.
- Từ 900px: chi tiết phòng có cột thông tin liên hệ; chỉ giữ cố định cột này trên màn hình đủ rộng.
- Từ 1024px: danh sách phòng ba cột. Trang chủ có thể bốn cột từ 1200px.
- Header chuyển sang menu thu gọn dưới 1200px; menu dài cuộn trong khung, không làm rộng cả trang.
- Bảng dữ liệu được cuộn trong vùng chứa. Không che overflow toàn trang để giấu lỗi bố cục.

## Tương tác và khả năng tiếp cận

- Bộ lọc là nút có `aria-expanded` và `aria-controls`; thao tác xóa bộ lọc là nút riêng, không lồng nút.
- Các ảnh thu nhỏ có tên truy cập và `aria-pressed` cho ảnh đang chọn.
- Menu và trợ lý đóng bằng Escape; trả focus về nút mở khi thích hợp.
- Trợ lý là hộp thoại không khóa phần còn lại của trang; khi mở focus vào ô hỏi, câu trả lời mới được thông báo qua vùng log.
- Tôn trọng `prefers-reduced-motion`; dùng kích thước ảnh/aspect-ratio để dự trữ chỗ khi tải.
- Giữ đăng nhập email/mật khẩu, xác thực, thông báo, kiểm duyệt, thanh toán và hợp đồng theo nghiệp vụ hiện tại.

## Kiểm tra và giới hạn

Chạy build, kiểm thử frontend và lint các component đã chỉnh. Đo tương phản từ token và xác nhận tài nguyên font tồn tại. Kiểm thử chức năng vẫn cần đối chiếu trước khi phát hành.

Đo token hiện tại: chữ trắng/nút xanh **6,33:1**; chữ chính/trắng **11,85:1**; chữ phụ/trắng **5,52:1**; chữ phụ/nền trang **5,12:1**. Đây là kết quả cho các cặp màu này, không phải chứng nhận toàn bộ giao diện.

Quyền trình duyệt hiện chặn `http://localhost:5173`. Chưa xác minh bằng ảnh chụp thật ở 375, 768, 1024 và 1440px; không coi kiểm thử mã nguồn là bằng chứng pixel hoặc chứng nhận WCAG toàn trang.
