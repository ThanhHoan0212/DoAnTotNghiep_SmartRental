package com.phongtro.backend.service;

import com.phongtro.backend.entity.*;
import java.time.*;
import java.time.format.DateTimeFormatter;
import java.util.UUID;
import java.util.stream.Collectors;

public final class DepositFinalizer {
    private DepositFinalizer() {}

    public static void apply(Contract contract, Room room, String reference) {
        Instant now = Instant.now();
        contract.setDepositPaidAt(now);
        contract.setPaymentReference(reference);
        contract.setFormalizedAt(now);
        contract.setContractCode("HD-" + today().format(DateTimeFormatter.ofPattern("yyyyMM"))
                + "-" + UUID.randomUUID().toString().substring(0, 8).toUpperCase());

        User landlord = contract.getLandlord();
        User tenant = contract.getTenant();

        String landlordIdCard = (landlord != null && landlord.getIdCardNumber() != null && !landlord.getIdCardNumber().isBlank())
                ? landlord.getIdCardNumber() : "Theo hồ sơ xác thực số SmartRental";
        String landlordIdAddress = (landlord != null && landlord.getIdCardAddress() != null && !landlord.getIdCardAddress().isBlank())
                ? landlord.getIdCardAddress() : "Theo thông tin đăng ký tài khoản";

        String tenantIdCard = (tenant != null && tenant.getIdCardNumber() != null && !tenant.getIdCardNumber().isBlank())
                ? tenant.getIdCardNumber() : "Theo hồ sơ xác thực số SmartRental";
        String tenantIdAddress = (tenant != null && tenant.getIdCardAddress() != null && !tenant.getIdCardAddress().isBlank())
                ? tenant.getIdCardAddress() : "Theo thông tin đăng ký tài khoản";

        String amenitiesStr = "Tiện ích cơ bản";
        if (room != null && room.getAmenities() != null && !room.getAmenities().isEmpty()) {
            amenitiesStr = room.getAmenities().stream()
                    .map(Amenity::getName)
                    .collect(Collectors.joining(", "));
        }

        String fullAddress = (room != null)
                ? String.format("%s%s, %s, %s",
                    room.getAddress() != null ? room.getAddress() : "",
                    (room.getWard() != null && !room.getWard().isBlank()) ? ", " + room.getWard() : "",
                    room.getDistrict() != null ? room.getDistrict() : "",
                    room.getCity() != null ? room.getCity() : "Hồ Chí Minh")
                : "Chưa xác định";

        String areaStr = (room != null && room.getArea() != null) ? room.getArea() + " m²" : "Đang cập nhật";

        String terms = (contract.getTerms() != null && !contract.getTerms().isBlank())
                ? contract.getTerms()
                : "Hai bên cam kết tuân thủ đầy đủ các thỏa thuận theo quy chế thuê trọ của hệ thống SmartRental.";

        long rentVal = contract.getMonthlyRent() != null ? contract.getMonthlyRent().longValue() : 0L;
        long depVal = contract.getDepositAmount() != null ? contract.getDepositAmount().longValue() : 0L;

        String document = "PHỤ LỤC II\n"
                + "HỢP ĐỒNG THUÊ NHÀ Ở (PHÒNG TRỌ)\n"
                + "(Ban hành kèm theo Nghị định số 96/2024/NĐ-CP ngày 24 tháng 7 năm 2024 của Chính phủ)\n"
                + "CỘNG HÒA XÃ HỘI CHỦ NGHĨA VIỆT NAM\n"
                + "Độc lập – Tự do – Hạnh phúc\n"
                + "--------------------------------------------------\n\n"
                + "Hôm nay, " + today().format(DateTimeFormatter.ofPattern("'ngày' dd 'tháng' MM 'năm' yyyy")) + ", tại nền tảng giao dịch thuê trọ điện tử SmartRental;\n"
                + "Số hợp đồng: " + contract.getContractCode() + "\n\n"
                + "Căn cứ Bộ luật Dân sự ngày 24 tháng 11 năm 2015;\n"
                + "Căn cứ Luật Nhà ở ngày 27 tháng 11 năm 2023;\n"
                + "Căn cứ Luật Kinh doanh bất động sản ngày 28 tháng 11 năm 2023;\n"
                + "Căn cứ Nghị định số 96/2024/NĐ-CP ngày 24 tháng 7 năm 2024 của Chính phủ quy định chi tiết một số điều của Luật Kinh doanh bất động sản;\n"
                + "Căn cứ Luật Giao dịch điện tử số 20/2023/QH15;\n\n"
                + "Hai bên chúng tôi gồm:\n\n"
                + "I. BÊN CHO THUÊ NHÀ Ở (sau đây gọi tắt là Bên cho thuê / Bên A):\n"
                + "- Họ và tên cá nhân: " + (landlord != null && landlord.getFullName() != null ? landlord.getFullName() : "") + "\n"
                + "- Thẻ căn cước công dân/hộ chiếu số: " + landlordIdCard + "\n"
                + "- Nơi đăng ký cư trú / Địa chỉ liên hệ: " + landlordIdAddress + "\n"
                + "- Điện thoại liên hệ: " + (landlord != null && landlord.getPhone() != null ? landlord.getPhone() : "Chưa cung cấp") + "\n"
                + "- Email: " + (landlord != null && landlord.getEmail() != null ? landlord.getEmail() : "") + "\n\n"
                + "II. BÊN THUÊ NHÀ Ở (sau đây gọi tắt là Bên thuê / Bên B):\n"
                + "- Họ và tên cá nhân: " + (tenant != null && tenant.getFullName() != null ? tenant.getFullName() : "") + "\n"
                + "- Thẻ căn cước công dân/hộ chiếu số: " + tenantIdCard + "\n"
                + "- Nơi đăng ký cư trú / Địa chỉ liên hệ: " + tenantIdAddress + "\n"
                + "- Điện thoại liên hệ: " + (tenant != null && tenant.getPhone() != null ? tenant.getPhone() : "Chưa cung cấp") + "\n"
                + "- Email: " + (tenant != null && tenant.getEmail() != null ? tenant.getEmail() : "") + "\n\n"
                + "Hai bên chúng tôi thống nhất ký kết hợp đồng cho thuê nhà ở (phòng trọ) với các nội dung sau đây:\n\n"
                + "Điều 1. Các thông tin về nhà ở cho thuê\n"
                + "1. Loại nhà ở: Phòng trọ / Căn hộ mini khép kín phục vụ lưu trú.\n"
                + "2. Tên tài sản: " + (room != null && room.getTitle() != null ? room.getTitle() : "") + "\n"
                + "3. Vị trí, địa điểm nhà ở: " + fullAddress + "\n"
                + "4. Diện tích sử dụng nhà ở: " + areaStr + "\n"
                + "5. Hiện trạng chất lượng nhà ở: Nhà kiên cố, hệ thống cấp thoát nước, nguồn điện, cửa và các thiết bị vệ sinh hoạt động tốt, bảo đảm an toàn sinh hoạt.\n"
                + "6. Công năng sử dụng: Dùng để ở và sinh hoạt cá nhân hợp pháp.\n"
                + "7. Trang thiết bị kèm theo: " + amenitiesStr + "\n\n"
                + "Điều 2. Giá thuê nhà ở và chi phí sử dụng dịch vụ\n"
                + "1. Giá thuê nhà ở là: " + String.format("%,d", rentVal) + " VNĐ/tháng. Giá thuê này ổn định trong suốt thời hạn hợp đồng.\n"
                + "2. Tiền đặt cọc bảo đảm thực hiện hợp đồng: " + String.format("%,d", depVal) + " VNĐ. Hệ thống đã ghi nhận kết quả thanh toán cọc (Mã giao dịch: " + reference + ").\n"
                + "3. Chi phí sử dụng điện, nước, internet và dịch vụ khác do Bên thuê thanh toán theo thực tế chỉ số tiêu thụ hoặc định mức thỏa thuận giữa hai bên.\n\n"
                + "Điều 3. Phương thức và thời hạn thanh toán\n"
                + "1. Phương thức thanh toán: Thanh toán bằng tiền Việt Nam đồng thông qua chuyển khoản ngân hàng hoặc cổng thanh toán số trên nền tảng SmartRental.\n"
                + "2. Thời hạn thanh toán: Tiền thuê phòng được thanh toán định kỳ hàng tháng, chậm nhất vào ngày " + contract.getPaymentDueDay() + " của mỗi kỳ thuê.\n\n"
                + "Điều 4. Thời hạn cho thuê, thời điểm giao, nhận nhà ở cho thuê\n"
                + "1. Thời hạn cho thuê nhà ở: Bắt đầu từ ngày " + contract.getStartDate() + " đến hết ngày " + contract.getEndDate() + ".\n"
                + "2. Thời điểm bàn giao nhà ở: Ngày " + contract.getStartDate() + ".\n"
                + "3. Gia hạn thuê: Trước khi hết hạn 30 ngày, Bên thuê có nguyện vọng tiếp tục thuê phải thông báo cho Bên cho thuê để thỏa thuận gia hạn hợp đồng bằng văn bản điện tử trên hệ thống.\n\n"
                + "Điều 5. Sử dụng nhà ở thuê và trật tự an toàn\n"
                + "1. Mục đích sử dụng: Bên thuê chỉ sử dụng vào mục đích để ở; không được sử dụng vào mục đích kinh doanh trái phép, không chứa chấp hàng cấm hoặc chất cháy nổ.\n"
                + "2. Tuân thủ nội quy: Bên thuê có trách nhiệm tuân thủ nội quy khu nhà trọ, bảo đảm an toàn phòng cháy chữa cháy, giữ gìn trật tự và vệ sinh môi trường chung; đăng ký tạm trú đúng quy định pháp luật.\n\n"
                + "Điều 6. Quyền và nghĩa vụ của Bên cho thuê (theo Điều 18, 19 Luật Kinh doanh bất động sản 2023)\n"
                + "1. Quyền của Bên cho thuê: Nhận đủ tiền thuê và cọc đúng hạn; yêu cầu Bên thuê bảo quản tài sản; bồi thường hư hỏng do lỗi Bên thuê; đơn phương chấm dứt hợp đồng khi Bên thuê vi phạm nghiêm trọng; yêu cầu bàn giao lại phòng khi hết hạn.\n"
                + "2. Nghĩa vụ của Bên cho thuê: Bàn giao nhà ở đúng thời hạn và hiện trạng cam kết; bảo đảm cho Bên thuê sử dụng ổn định; sửa chữa kịp thời các hư hỏng kết cấu nhà ở; không tự ý vào phòng thuê khi chưa được Bên thuê đồng ý; hoàn trả tiền cọc đúng quy định.\n\n"
                + "Điều 7. Quyền và nghĩa vụ của Bên thuê (theo Điều 20, 21 Luật Kinh doanh bất động sản 2023)\n"
                + "1. Quyền của Bên thuê: Nhận bàn giao phòng trọ đúng hiện trạng; yêu cầu bảo trì, sửa chữa hư hỏng kết cấu tự nhiên; nhận lại tiền đặt cọc khi thanh lý hợp đồng đúng thỏa thuận.\n"
                + "2. Nghĩa vụ của Bên thuê: Sử dụng phòng đúng mục đích; thanh toán tiền thuê, điện, nước đúng hạn; không tự ý cải tạo, phá dỡ làm thay đổi kết cấu; không cho thuê lại nếu không có sự đồng ý bằng văn bản của Bên cho thuê; bồi thường nếu làm mất mát, hư hỏng tài sản do lỗi của mình.\n\n"
                + "Điều 8. Trách nhiệm do vi phạm hợp đồng và Sự kiện bất khả kháng\n"
                + "1. Bên nào vi phạm hợp đồng mà gây thiệt hại cho bên kia thì phải bồi thường toàn bộ thiệt hại thực tế phát sinh theo quy định pháp luật.\n"
                + "2. Miễn trừ trách nhiệm bồi thường nếu việc không thực hiện được hợp đồng do sự kiện bất khả kháng (thiên tai, dịch bệnh, giải tỏa mặt bằng theo quyết định của cơ quan Nhà nước).\n\n"
                + "Điều 9. Thỏa thuận bổ sung riêng của hai bên\n"
                + terms + "\n\n"
                + "Điều 10. Chấm dứt hợp đồng và Tất toán hoàn cọc (Contract Closure)\n"
                + "1. Hợp đồng chấm dứt khi hết thời hạn thuê, theo thỏa thuận của hai bên hoặc đơn phương chấm dứt hợp pháp khi một bên vi phạm nghiêm trọng.\n"
                + "2. Khi hợp đồng chấm dứt, Bên cho thuê hoàn trả lại tiền đặt cọc cho Bên thuê sau khi đã nghiệm thu phòng và khấu trừ các chi phí công nợ, bồi thường hư hỏng (nếu có) thông qua quy trình Tất toán trên hệ thống SmartRental.\n\n"
                + "Điều 11. Giải quyết tranh chấp\n"
                + "Các bên có trách nhiệm thương lượng, hòa giải khi có tranh chấp phát sinh (có thể đề nghị Ban quản trị SmartRental hỗ trợ qua Trung tâm Khiếu nại). Trường hợp không tự thỏa thuận được, tranh chấp sẽ được đưa ra Tòa án nhân dân có thẩm quyền để giải quyết theo quy định pháp luật.\n\n"
                + "Điều 12. Hình thức hợp đồng điện tử và Giá trị pháp lý (VNPT SmartCA)\n"
                + "1. Hợp đồng này được tạo lập và ký kết dưới dạng thông điệp dữ liệu điện tử theo quy định của Luật Giao dịch điện tử số 20/2023/QH15.\n"
                + "2. Nội dung hợp đồng được giữ nguyên và đối chiếu bằng mã SHA-256 khi hai bên ký. Nếu máy chủ bật chế độ thử nghiệm, bước ký chỉ phục vụ mô phỏng, không phải chữ ký số thật. Thông tin xác nhận của mỗi bên được lưu riêng.\n"
                + "3. Hợp đồng có hiệu lực kể từ thời điểm cả Bên cho thuê và Bên thuê hoàn tất ký số điện tử trên hệ thống SmartRental.";

        contract.setDocumentContent(document);
        contract.setDocumentHash(ContractDocument.hash(document));
        contract.setSignatureDeadline(ContractDocument.deadline(contract));
        contract.setStatus(ContractStatus.AWAITING_SIGNATURES);
    }

    private static LocalDate today() { return LocalDate.now(ZoneId.of("Asia/Ho_Chi_Minh")); }
}
