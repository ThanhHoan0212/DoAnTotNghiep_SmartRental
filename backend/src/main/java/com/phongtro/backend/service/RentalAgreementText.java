package com.phongtro.backend.service;

import com.phongtro.backend.entity.Amenity;
import com.phongtro.backend.entity.Contract;
import com.phongtro.backend.entity.ContractStatus;
import com.phongtro.backend.entity.Room;
import com.phongtro.backend.entity.User;

import java.text.NumberFormat;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneId;
import java.time.format.DateTimeFormatter;
import java.util.Locale;
import java.util.stream.Collectors;
import java.util.stream.Stream;

/** Builds a preview or the snapshot for a new deposit. Existing snapshots are read verbatim. */
public final class RentalAgreementText {
    private static final DateTimeFormatter DATE = DateTimeFormatter.ofPattern("dd/MM/yyyy");
    private static final DateTimeFormatter TIME = DateTimeFormatter.ofPattern("HH:mm:ss dd/MM/yyyy")
            .withZone(ZoneId.of("Asia/Ho_Chi_Minh"));
    private static final String UNKNOWN = "Chưa cung cấp";

    private RentalAgreementText() {}

    public static boolean isDraft(Contract c) {
        return (c.getStatus() == ContractStatus.PENDING || c.getStatus() == ContractStatus.AWAITING_DEPOSIT)
                && c.getDocumentContent() == null && c.getDocumentHash() == null && c.getDepositPaidAt() == null
                && c.getTenantSignedAt() == null && c.getLandlordSignedAt() == null;
    }

    public static String draft(Contract c) {
        if (!isDraft(c)) throw new IllegalArgumentException("Chỉ tạo dự thảo cho yêu cầu thuê chưa đặt cọc.");
        return compose(c, c.getRoom(), true);
    }

    static String forSigning(Contract c, Room room) {
        return compose(c, room, false);
    }

    private static String compose(Contract c, Room room, boolean draft) {
        String start = date(c.getStartDate());
        String end = date(c.getEndDate());
        String rent = amount(c.getMonthlyRent());
        String deposit = amount(c.getDepositAmount());
        String due = c.getPaymentDueDay() == null ? "theo ngày hai bên thống nhất"
                : "chậm nhất vào ngày " + c.getPaymentDueDay() + " hằng tháng";
        String reference = draft ? "DỰ THẢO · Mã yêu cầu " + field(c.getRequestCode() == null ? c.getContractCode() : c.getRequestCode())
                : "Mã hợp đồng " + field(c.getContractCode()) + " · Lập lúc " + time(c.getFormalizedAt());
        String payment = draft ? "Khoản cọc dự kiến là " + deposit + ". Bản dự thảo này chưa xác nhận việc thanh toán."
                : "SmartRental ghi nhận khoản cọc " + deposit + " lúc " + time(c.getDepositPaidAt())
                    + ". Mã giao dịch " + field(c.getPaymentReference()) + ".";
        String signing = draft ? "Sau khi ghi nhận cọc, SmartRental lập bản để ký và thông báo hạn ký cho hai bên."
                : "Hai bên hoàn tất ký trước " + time(c.getSignatureDeadline()) + ".";
        String terms = c.getTerms() == null || c.getTerms().isBlank() ? "Không có thỏa thuận bổ sung."
                : "Các đề xuất sau trở thành thỏa thuận khi cả hai bên ký hợp đồng.\n"
                  + c.getTerms().strip().lines().map(line -> "- " + line).collect(Collectors.joining("\n"));
        return String.join("\n\n",
                "HỢP ĐỒNG THUÊ PHÒNG TRỌ\n(" + reference + ")\n"
                + "Thời hạn thuê từ " + start + " đến hết " + end + ".\n"
                + "Tiền thuê " + rent + "/tháng  ·  Tiền đặt cọc " + deposit + ".",
                party("I. Bên cho thuê (Bên A)", c.getLandlord()),
                party("II. Bên thuê (Bên B)", c.getTenant()),
                """
                Điều 1. Phòng thuê và mục đích sử dụng
                Bên A cho Bên B thuê phòng để ở. Tên phòng trên tin đăng là “%s”.
                Địa chỉ phòng thuê — %s.
                Diện tích sử dụng — %s. Tiện ích theo tin đăng — %s.
                Bên A cung cấp thông tin thửa đất và giấy tờ về quyền cho thuê trước khi ký. Hai bên ghi rõ phần sử dụng riêng và chung tại Điều 9 hoặc trong phụ lục.
                """.formatted(field(room == null ? null : room.getTitle()), address(room),
                        measure(room == null ? null : room.getArea(), " m²"), amenities(room)).strip(),
                """
                Điều 2. Giá thuê và kỳ thanh toán
                Bên B trả Bên A %s mỗi tháng, %s. Giá thuê ổn định trong thời hạn thuê, trừ khi hai bên thỏa thuận khác bằng văn bản hoặc pháp luật quy định khác.
                Bên B trả bằng đồng Việt Nam qua chuyển khoản hoặc cổng thanh toán trên SmartRental. Hai bên lưu chứng từ ghi rõ kỳ thuê và số tiền đã trả.
                Với kỳ thuê lẻ, hai bên thống nhất cách tính và hạn trả trước khi thu tiền.
                """.formatted(rent, due).strip(),
                """
                Điều 3. Điện, nước và dịch vụ
                Hai bên xác định khoản đã gồm trong giá thuê và đơn giá dịch vụ trước khi sử dụng. Bên A ghi riêng từng khoản trên hóa đơn.
                Điện, nước theo đồng hồ được tính bằng chênh lệch chỉ số cuối kỳ và đầu kỳ nhân với đơn giá. Nếu tính nước theo người hoặc theo mức cố định, hai bên ghi rõ số người, kỳ tính và mức thu tương ứng.
                Phí internet, giữ xe và dịch vụ khác theo thỏa thuận và quy định áp dụng. Bên B có quyền yêu cầu giải thích hoặc điều chỉnh khoản tính sai.
                """.strip(),
                """
                Điều 4. Tiền đặt cọc
                %s
                Tiền cọc bảo đảm việc thực hiện hợp đồng. Hai bên chỉ dùng tiền cọc để trả tiền thuê khi có thỏa thuận. Việc đối chiếu và hoàn cọc thực hiện theo Điều 10.
                Nếu hết hạn ký mà hợp đồng chưa được hai bên ký đầy đủ, hai bên đối chiếu chứng từ và thống nhất cách xử lý khoản cọc theo thỏa thuận và pháp luật áp dụng.
                """.formatted(payment).strip(),
                """
                Điều 5. Thời hạn thuê và bàn giao
                Thời hạn thuê từ %s đến hết %s. Ngày dự kiến bàn giao là %s. Nếu cần đổi ngày, hai bên xác nhận lại bằng văn bản.
                Khi nhận phòng, hai bên lập biên bản ghi số chìa khóa, chỉ số điện nước, danh mục thiết bị, tình trạng hoạt động và hư hỏng có sẵn. Mỗi bên giữ một bản cùng ảnh đối chiếu nếu có.
                """.formatted(start, end, start).strip(),
                """
                Điều 6. Quyền và nghĩa vụ của Bên A
                Bên A cam kết có quyền cho thuê, bàn giao đúng phòng và bảo đảm Bên B sử dụng ổn định. Bên A tôn trọng quyền riêng tư, thống nhất với Bên B trước khi vào phòng và phối hợp thực hiện thủ tục cư trú.
                Bên A có quyền nhận tiền thuê đúng hạn, yêu cầu Bên B bảo quản tài sản và nhận lại phòng khi hợp đồng kết thúc.
                Bên A sửa chữa kịp thời các hư hỏng do xuống cấp tự nhiên của kết cấu phòng, đường điện, đường nước và thiết bị đã bàn giao.
                """.strip(),
                """
                Điều 7. Quyền và nghĩa vụ của Bên B
                Bên B có quyền nhận phòng đúng thỏa thuận, yêu cầu sửa chữa và nhận lại khoản cọc còn được hoàn. Bên B trả tiền đúng hạn, giữ vệ sinh, bảo đảm an toàn phòng cháy, tôn trọng trật tự chung và thực hiện nghĩa vụ cư trú.
                Bên B báo ngay cho Bên A khi phát hiện sự cố. Việc thay đổi kết cấu hoặc cho thuê lại phải được Bên A đồng ý bằng văn bản và phù hợp với quy định áp dụng.
                """.strip(),
                """
                Điều 8. Sửa chữa, thiệt hại và sự cố
                Khi phát hiện hư hỏng, hai bên ghi nhận hiện trạng, nguyên nhân và phương án sửa chữa. Bên gây thiệt hại do lỗi của mình chịu chi phí khắc phục theo thỏa thuận và pháp luật. Hao mòn tự nhiên khi sử dụng đúng mục đích được loại khỏi khoản bồi thường.
                Khi xảy ra sự kiện bất khả kháng, bên bị ảnh hưởng thông báo cho bên kia ngay khi có thể, cung cấp căn cứ và phối hợp hạn chế thiệt hại.
                """.strip(),
                "Điều 9. Thỏa thuận bổ sung\n" + terms,
                """
                Điều 10. Gia hạn, chấm dứt và hoàn cọc
                Nếu muốn thuê tiếp, Bên B thông báo cho Bên A trước khi hết hạn ít nhất 30 ngày để hai bên thỏa thuận gia hạn bằng văn bản.
                Hợp đồng kết thúc khi hết hạn mà không gia hạn, khi hai bên thỏa thuận chấm dứt hoặc khi có căn cứ khác theo pháp luật. Bên đơn phương chấm dứt phải có căn cứ và thông báo bằng văn bản trước ít nhất 30 ngày, trừ khi hai bên có thỏa thuận khác hoặc pháp luật quy định khác.
                Khi trả phòng, hai bên đối chiếu biên bản bàn giao, chốt chỉ số điện nước, bàn giao chìa khóa và lập bảng tất toán. Bảng ghi rõ từng khoản chưa thanh toán, khoản bồi thường có căn cứ, số tiền cọc được hoàn, ngày và cách hoàn trả.
                Bên A trả lại phần cọc còn lại sau khi trừ các khoản hai bên đã thống nhất hoặc có quyết định của cơ quan có thẩm quyền. Hai bên lưu chứng từ hoàn tiền.
                """.strip(),
                """
                Điều 11. Thông báo và giải quyết tranh chấp
                Hai bên sử dụng thông tin liên hệ ghi trong hợp đồng và thông báo cho nhau khi có thay đổi. Nếu có bất đồng, hai bên đối chiếu hợp đồng, hóa đơn, biên bản và chứng từ để thương lượng.
                Hai bên có thể đề nghị SmartRental hỗ trợ tra soát giao dịch. Mỗi bên có quyền yêu cầu cơ quan có thẩm quyền giải quyết tranh chấp theo pháp luật.
                """.strip(),
                """
                Điều 12. Ký kết và hiệu lực
                %s Các mốc thời gian trong hợp đồng tính theo giờ Việt Nam (GMT+7).
                Hai bên xác nhận đã đọc và đồng ý với cùng một nội dung. Hợp đồng có hiệu lực khi bên cuối cùng hoàn tất ký, trừ trường hợp pháp luật có quy định khác. Ngày lập văn bản và ngày hoàn tất ký có thể khác nhau.
                Mỗi bên lưu bản PDF gốc có chữ ký số để đối chiếu. Bản mô phỏng và bản ký thử nghiệm chỉ dùng để kiểm thử.
                """.formatted(signing).strip());
    }

    private static String party(String role, User user) {
        if (user == null) return role + "\n" + UNKNOWN;
        return String.join("\n", role,
                "Họ và tên — " + field(user.getFullName()) + "  ·  Số giấy tờ — " + field(user.getIdCardNumber()),
                "Địa chỉ — " + field(user.getIdCardAddress()),
                "Điện thoại — " + field(user.getPhone()) + "  ·  Email — " + field(user.getEmail()));
    }

    private static String address(Room room) {
        if (room == null) return UNKNOWN;
        return field(Stream.of(room.getAddress(), room.getWard(), room.getDistrict(), room.getCity())
                .filter(value -> value != null && !value.isBlank()).map(String::strip).collect(Collectors.joining(", ")));
    }

    private static String amenities(Room room) {
        if (room == null || room.getAmenities() == null) return "Chưa có danh mục";
        String items = room.getAmenities().stream().map(Amenity::getName)
                .filter(value -> value != null && !value.isBlank()).map(RentalAgreementText::field)
                .distinct().sorted().collect(Collectors.joining(", "));
        return items.isEmpty() ? "Chưa có danh mục" : items;
    }

    private static String field(String value) {
        return value == null || value.isBlank() ? UNKNOWN : value.strip().replaceAll("[\\p{Cc}\\p{Zl}\\p{Zp}]+", " ");
    }

    private static String amount(Double value) { return measure(value, " đồng"); }

    private static String measure(Double value, String unit) {
        if (value == null || !Double.isFinite(value)) return UNKNOWN;
        return NumberFormat.getNumberInstance(Locale.forLanguageTag("vi-VN")).format(value) + unit;
    }

    private static String date(LocalDate date) { return date == null ? UNKNOWN : DATE.format(date); }

    private static String time(Instant time) { return time == null ? UNKNOWN : TIME.format(time); }
}
