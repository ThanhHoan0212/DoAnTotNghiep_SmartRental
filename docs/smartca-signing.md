# Ký số PDF hợp đồng bằng VNPT SmartCA

Luồng web dùng API SmartCA v1 và xác nhận trên ứng dụng điện thoại. Người ký kiểm tra hợp đồng rồi xác nhận bằng chính ứng dụng SmartCA. Web không nhận PIN, mật khẩu hoặc OTP SmartCA; không trộn với luồng SmartCA tích hợp v2.

## Cấu hình

Giữ thông tin bí mật ở `backend/.env`, không đưa lên frontend hoặc commit Git:

```env
VNPT_SMARTCA_BASE_URL=https://rmgateway.vnptit.vn/sca/sp769
VNPT_SMARTCA_SP_ID=
VNPT_SMARTCA_SP_PASSWORD=
VNPT_SMARTCA_SANDBOX_MODE=false
VNPT_SMARTCA_TRUSTED_CERTIFICATES_PEM=trust/uat/vnpt-root-ca.pem
VNPT_SMARTCA_TRUSTED_CA_SHA256=4A807E5AEB67976040AF2965D3C2AAC87E76954ED86A488D1C8ABD3AB596AB49
VNPT_SMARTCA_TRUSTED_CA_UAT_ONLY=true
VNPT_SMARTCA_REVOCATION_ENABLED=true
VNPT_SMARTCA_TRANSACTION_MINUTES=10
```

Đây là cấu hình kết nối UAT thật, khác chế độ mô phỏng nội bộ. Cần VNPT xác nhận bộ Client ID/Secret được cấp có dùng tương ứng với SP ID/Password của API này không. Tài khoản người ký cần chứng thư đã kích hoạt; danh sách rỗng chưa thể ký.

Tệp `trusted-certificates-pem` chứa CA tin cậy nhận từ VNPT qua kênh chính thức và đối chiếu fingerprint độc lập. Không lấy `root_cert` từ phản hồi API rồi tự động coi là tin cậy. Đường dẫn tương đối tính từ thư mục chạy backend. Mã hiện hỗ trợ chứng thư RSA từ 2048 bit, có quyền digitalSignature/contentCommitment, đúng UID của hồ sơ eKYC và còn hạn.

Mặc định kiểm tra thu hồi qua PKIX/OCSP/CRL, lỗi kiểm tra sẽ chặn ghi nhận chữ ký. Chỉ môi trường dev/test/local cho phép tắt kiểm tra thu hồi để thử với CA tự tạo; profile production luôn bắt buộc kiểm tra. Máy chủ cần truy cập được dịch vụ kiểm tra thu hồi của CA. Chứng chỉ HTTPS của API cũng phải hợp lệ; không có tùy chọn bỏ xác minh TLS.

`trusted-ca-sha256` khóa CA theo fingerprint DER SHA-256; có thể cấu hình nhiều fingerprint cách nhau bằng dấu phẩy khi xoay vòng CA. `trusted-ca-uat-only=true` bắt buộc có fingerprint và chỉ cho phép gateway UAT trong dev/test/local. Không dùng cấu hình CA UAT này để triển khai production.

`VNPT_SMARTCA_SANDBOX_MODE=true` chỉ có hiệu lực ở dev/test/local: mô phỏng hai bên ký, PDF có cảnh báo và không chứa chữ ký CA thật. Không trộn chữ ký mô phỏng với chữ ký thật trên một hợp đồng. Không tự thay đổi cấu hình `.env` đang dùng khi triển khai mã này.

## Nghiệp vụ và lưu trữ

- Hợp đồng đã cọc, trạng thái chờ ký, còn hạn, phòng còn được giữ và không có yêu cầu hủy/chấm dứt đang mở.
- Lấy người ký từ tài khoản đã xác thực, chọn chứng thư phù hợp. Chứng thư không khớp UID/serial/CA hoặc đã hết hạn sẽ bị chặn.
- Mỗi hợp đồng có tối đa một yêu cầu đang chờ. Cùng người mở lại được khôi phục yêu cầu cũ; bên còn lại chờ đến khi yêu cầu hoàn tất hoặc hết hạn.
- Khi tác vụ nền đã hoàn tất bước ký, mở lại cửa sổ sẽ khôi phục cả kết quả đã ký để không hiển thị nhầm bước tạo yêu cầu mới.
- Migration V37 lưu PDF, byte cần ký, chuỗi chứng thư, mã giao dịch VNPT, phiên bản tài liệu và thời hạn vào database. Khởi động lại backend không xóa giao dịch.
- Migration V38 và tác vụ nền tự truy vấn kết quả ký thật dù người dùng đã đóng web. Mỗi đợt xử lý tối đa 10 yêu cầu; yêu cầu còn chờ được kiểm tra lại sau 15 giây, lỗi được lùi 60 giây để không gọi dồn. Tác vụ không khởi tạo ký mới, không xác nhận hộ người ký và không tự hoàn tất mô phỏng.
- Kiểm tra kết quả theo đúng `doc_id`, không lấy chữ ký đầu tiên trong mảng. HTTP 200 và trạng thái SIGNED không đủ để hoàn tất.
- Chỉ ghi nhận sau khi xác minh chữ ký bằng khóa công khai, nội dung PDF không đổi, chứng thư tin cậy và không bị thu hồi. Hai chữ ký cùng xác nhận nội dung đã thống nhất; chữ ký thứ hai là một revision PDF tăng dần, giữ chữ ký thứ nhất.
- Hai bên hoàn tất thì hợp đồng ACTIVE, phòng RENTED. Hủy/hết hạn và kết quả đến muộn không thể kích hoạt lại hợp đồng.
- Hủy yêu cầu trong SmartRental vô hiệu hóa kết quả đến muộn tại ứng dụng. Nếu SmartCA vẫn còn thông báo, người dùng chọn Từ chối trên SmartCA.
- Hợp đồng cũ chỉ có chuỗi chữ ký/ảnh không được tự chuyển thành PDF đã xác minh. Cần xử lý lại theo thỏa thuận thay vì tạo bằng chứng ký hồi tố.

## PDF và API

PDFBox tạo PDF Unicode tiếng Việt. CMS/CAdES detached chứa chứng thư và thuộc tính SigningCertificateV2; backend gửi SHA-256 của các thuộc tính CMS tới dịch vụ ký hash, rồi ghép chữ ký RSA trả về vào PDF. Vì vậy hash gửi SmartCA khác hash văn bản hợp đồng. Không gửi hash văn bản rồi tuyên bố đó là chữ ký PDF.

Các endpoint yêu cầu JWT:

- `GET /api/v1/smartca/capabilities`, `/api/v1/smartca/certificates`.
- `POST /api/v1/contracts/{id}/smartca/initiate` với `serialNumber` đã chọn.
- `GET /api/v1/contracts/{id}/smartca/current` để khôi phục yêu cầu.
- `GET /api/v1/contracts/{id}/smartca/status/{transactionId}` để kiểm tra.
- `POST /api/v1/contracts/{id}/smartca/cancel/{transactionId}`.
- `POST /api/v1/contracts/{id}/smartca/confirm` chỉ xác nhận mô phỏng khi máy chủ cho phép.
- `GET /api/v1/contracts/{id}/smartca/document/info` và `/document` trả trạng thái và PDF gốc. Chỉ các bên hoặc admin được đọc; các bên mới được ký.

Nút tải PDF tải nguyên byte trên server, giữ các chữ ký. In hoặc dựng lại HTML thành ảnh PDF không giữ chữ ký số. `integrityVerified` là kiểm tra tính toàn vẹn của file; xác minh CA/thu hồi được thực hiện khi ghi nhận ký. Chưa tích hợp dấu thời gian tin cậy hoặc lưu bằng chứng OCSP/CRL để xác minh dài hạn (LTV); không tuyên bố đạt mức LTV.

## Kiểm thử và điều kiện nghiệm thu UAT

Kiểm tra offline dùng CA và khóa thử sinh trong bộ nhớ: hai bên ký từng revision, kiểm tra cả hai chữ ký, giả mạo chữ ký, sửa PDF, nối dữ liệu chưa ký, sai danh tính/CA, giao dịch khác hợp đồng, mở lại yêu cầu, hết hạn/hủy và trạng thái hợp đồng. Khóa thử không được dùng như CA VNPT.

Nghiệm thu với VNPT cần: hai tài khoản Demo có chứng thư đang hoạt động; cấu hình SP đúng; CA UAT tin cậy; HTTPS và kiểm tra thu hồi hoạt động. Tạo hợp đồng mẫu, mỗi người tự xác nhận trên SmartCA Demo, tải PDF mở trong trình đọc có hỗ trợ chữ ký và kiểm tra sau khi khởi động lại backend. Không dùng kết quả mô phỏng/offline để khẳng định đã kết nối VNPT thành công.

Từ PowerShell trong `backend`, chạy `./Test-SmartCaConnection.ps1` để kiểm tra cấu hình và HTTPS. Thêm `-Offline` để chỉ kiểm tra cấu hình. Script không in thông tin bí mật, không gửi CCCD, không cấp chứng thư và không tạo yêu cầu ký. HTTP trả về chỉ chứng minh đã kết nối HTTPS, không chứng minh xác thực SP thành công.

`GET /smartca/capabilities` kiểm tra cả nội dung CA thay vì chỉ kiểm tra tệp tồn tại. Trường `ready` chỉ phản ánh cấu hình cục bộ; chứng thư người ký và kết nối VNPT vẫn được xác minh ở bước ký. Mã vấn đề không chứa mật khẩu hay đường dẫn tệp máy chủ.

Kiểm thử lưu trữ PostgreSQL chạy riêng khi đặt `RUN_SMARTCA_DATABASE_TEST=true` và chạy Maven với `-Dtest=SmartCaPersistenceIntegrationTest`. Dữ liệu người dùng/phòng/hợp đồng thử nghiệm tự rollback; không dùng tài khoản thật hoặc gọi API VNPT. Migration schema vẫn được Flyway áp dụng.

## Kết quả kiểm tra môi trường ngày 07/12/2026

- SP ID/Password đã có trong cấu hình; chưa xác nhận được quyền truy cập qua API VNPT.
- Người dùng xác nhận chứng thư Demo đang hoạt động. Chưa đối chiếu được chứng thư này qua API do lỗi kết nối bên dưới.
- Chưa cấu hình `VNPT_SMARTCA_TRUSTED_CERTIFICATES_PEM`.
- Kiểm tra HTTPS bằng HEAD, không gửi thông tin SP/CCCD: hệ thống báo `The remote certificate is invalid ... NotTimeValid`. Cần VNPT kiểm tra thời hạn chuỗi chứng chỉ HTTPS của môi trường UAT. Giữ xác minh TLS; không đổi sang production hoặc tự tin cậy chứng chỉ chưa được đối chiếu.

Sau khi nhận CA UAT từ VNPT và kết nối HTTPS hợp lệ, đặt đường dẫn CA trong `.env`, khởi động lại backend rồi đăng nhập bằng hồ sơ SmartRental có thông tin định danh khớp SmartCA. Mỗi bên tự xác nhận trên ứng dụng SmartCA Demo để nghiệm thu hai chữ ký.

## Cập nhật lấy CA ngày 08/12/2026

Đã lấy được CA UAT từ Test API bằng bộ thông tin UAT trong thư VNPT. Trường `root_cert` trống, nhưng `ca_cert` chứa CA tự ký `VNPT SMARTCA 2027`; chữ ký tự ký, quyền CA và thời hạn đã qua kiểm tra. Tệp nguồn và fingerprint ở [trust/unverified/README.md](../backend/trust/unverified/README.md). Cấu hình local UAT theo yêu cầu tiếp theo được ghi ở mục dưới; việc phê duyệt CA cho production vẫn cần nguồn xác nhận độc lập từ VNPT.

## Cấu hình local UAT theo yêu cầu hoàn thiện ngày 08/12/2026

- Đã chọn bản CA trên cho môi trường tích hợp thử nghiệm cục bộ, pin đúng fingerprint và giới hạn UAT; metadata và phạm vi ở [trust/uat/README.md](../backend/trust/uat/README.md). Chưa có xác nhận fingerprint độc lập cho production.
- `.env` dùng đúng bộ UAT đã gọi `get_certificate` thành công trên cổng VNPT. Bộ thông tin production cũ được giữ trong các khóa `VNPT_SMARTCA_PRODUCTION_*` trong chính `.env` đã được Git bỏ qua; không log giá trị.
- Ký thật qua API, không mô phỏng; xác minh thu hồi vẫn bật. Không tạo hoặc xác nhận hợp đồng thay người dùng trong quá trình cấu hình.
- Kiểm tra Java 21 trực tiếp vẫn thất bại với `CertificateExpiredException: NotAfter: Mon Dec 07 17:36:51 ICT 2026`. Đây là chứng thư trong chuỗi HTTPS của gateway, không phải CA ký số `VNPT SMARTCA 2027` còn hạn tới năm 2031. Chưa nghiệm thu được ký xuyên suốt qua backend cho đến khi VNPT khắc phục chuỗi HTTPS.

Chạy `java tools/CheckSmartCaTls.java` trong thư mục backend để kiểm tra bằng cùng Java runtime; lệnh chỉ HEAD, không gửi dữ liệu SP/người ký. `./Test-SmartCaConnection.ps1 -Offline` kiểm tra cấu hình CA/pin/môi trường và trả mã lỗi khác 0 nếu kiểm tra không đạt.

Nội dung gửi kỹ thuật VNPT khi cần xử lý gateway:

> Hệ thống tích hợp SmartRental đang gọi gateway UAT `https://rmgateway.vnptit.vn/sca/sp769`. Java 21 trả `SSLHandshakeException`, nguyên nhân `CertificateExpiredException: NotAfter: Mon Dec 07 17:36:51 ICT 2026`. Nhờ anh/chị kiểm tra và cập nhật chuỗi chứng chỉ HTTPS của gateway UAT. Chúng tôi đã lấy được chứng thư Demo qua Test API trên cổng đối tác và giữ xác minh TLS ở backend.

Bản chẩn đoán gateway, kết quả đối chứng HTTPS và nội dung gửi kỹ thuật đầy đủ: [smartca-uat-gateway-incident.md](smartca-uat-gateway-incident.md).

## Cấu hình SmartCA trên Render

1. Xác định môi trường chứng thư của cả hai bên ký. Dùng endpoint và cặp `VNPT_SMARTCA_SP_ID`/`VNPT_SMARTCA_SP_PASSWORD` do VNPT cấp cho cùng môi trường. Các URL hoặc thông tin OAuth bổ sung chỉ dùng theo tài liệu của gói tích hợp đã được cấp.
2. Lấy tệp CA tin cậy và xác nhận fingerprint qua nguồn VNPT được phê duyệt cho môi trường triển khai. Tải CA lên Render dưới dạng **Secret File** tên `smartca-ca.pem`, đặt `VNPT_SMARTCA_TRUSTED_CERTIFICATES_PEM=/etc/secrets/smartca-ca.pem` và cấu hình `VNPT_SMARTCA_TRUSTED_CA_SHA256` theo fingerprint đã kiểm tra. CA thử nghiệm hiện lưu trong `backend/trust/uat` chỉ được cấu hình cho local UAT.
3. Giữ `VNPT_SMARTCA_REVOCATION_ENABLED=true` và kiểm tra dịch vụ OCSP hoặc CRL đúng chuỗi phát hành. Đăng nhập với hồ sơ đã xác thực, gọi `GET /api/v1/smartca/capabilities`, rồi thử lấy danh sách chứng thư của chính người ký. Hai bên tự xác nhận từng lượt ký trên ứng dụng SmartCA đúng môi trường.

## SmartCA Demo trên Render

Chỉ bật chế độ này trên bản deploy dùng để trình diễn. Giữ Spring profile `prod` để bảo toàn cấu hình của các dịch vụ khác. Đặt các biến SmartCA sau cùng lúc trong **Environment** trên Render.

```dotenv
VNPT_SMARTCA_HOSTED_UAT_ENABLED=true
VNPT_SMARTCA_BASE_URL=https://rmgateway.vnptit.vn/sca/sp769
VNPT_SMARTCA_SANDBOX_MODE=false
VNPT_SMARTCA_TRUSTED_CERTIFICATES_PEM=/app/trust/uat/vnpt-root-ca.pem
VNPT_SMARTCA_TRUSTED_CA_SHA256=4A807E5AEB67976040AF2965D3C2AAC87E76954ED86A488D1C8ABD3AB596AB49
VNPT_SMARTCA_TRUSTED_CA_UAT_ONLY=true
VNPT_SMARTCA_REVOCATION_ENABLED=true
```

Thay `VNPT_SMARTCA_SP_ID` và `VNPT_SMARTCA_SP_PASSWORD` bằng bộ UAT đang dùng ở local, rồi chọn **Save, rebuild, and deploy**. Ảnh Docker đã chứa tệp CA UAT công khai. Khi mở hợp đồng mẫu, cửa sổ ký hiển thị **Môi trường SmartCA Demo** và PDF được đánh dấu là bản thử nghiệm. Dùng hồ sơ thử nghiệm có thông tin định danh khớp tài khoản Demo để tra chứng thư. Hoàn tất từng lượt ký trên ứng dụng **SmartCA Demo**.

Trên bản deploy Demo, bộ xác minh vẫn thử kiểm tra thu hồi. Chứng thư thử nghiệm do CA UAT đã cấu hình cấp trực tiếp có thể tiếp tục khi trạng thái thu hồi chưa xác định hoặc chứng thư thiếu cả nguồn OCSP lẫn CRL. Chứng thư đã bị thu hồi và các lỗi xác minh khác vẫn bị chặn. Production yêu cầu trạng thái thu hồi xác định.
4. Tải PDF gốc của hợp đồng sau khi hệ thống ghi nhận đủ hai chữ ký và kiểm tra cả hai chữ ký trong trình đọc PDF. Một yêu cầu HTTPS hợp lệ tới gateway chỉ xác nhận kết nối mạng.
