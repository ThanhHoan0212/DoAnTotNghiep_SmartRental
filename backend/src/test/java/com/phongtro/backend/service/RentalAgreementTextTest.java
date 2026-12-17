package com.phongtro.backend.service;

import com.phongtro.backend.entity.Amenity;
import com.phongtro.backend.entity.Contract;
import com.phongtro.backend.entity.ContractStatus;
import com.phongtro.backend.entity.Room;
import com.phongtro.backend.entity.User;
import org.apache.pdfbox.Loader;
import org.apache.pdfbox.text.PDFTextStripper;
import org.junit.jupiter.api.Test;

import java.time.LocalDate;
import java.util.Set;

import static org.junit.jupiter.api.Assertions.*;

class RentalAgreementTextTest {
    private final Room room = Room.builder().title("Phòng số 3")
            .address("12 Đường Mẫu").ward("Phường 2").district("Quận 5").city("TP. Hồ Chí Minh")
            .area(26.5).amenities(Set.of(Amenity.builder().name("Wifi").build(),
                    Amenity.builder().name("Ban công").build())).build();
    private final Contract contract = Contract.builder().contractCode("YC-123").requestCode("YC-123").room(room)
            .landlord(User.builder().fullName("Nguyễn Văn A").build())
            .tenant(User.builder().fullName("Trần Thị B").build())
            .status(ContractStatus.AWAITING_DEPOSIT).startDate(LocalDate.of(2030, 3, 1))
            .endDate(LocalDate.of(2031, 2, 28)).monthlyRent(4_250_000d).depositAmount(3_500_000d)
            .paymentDueDay(8).terms("Hai người ở.\nGửi một xe máy.").build();

    @Test void draftAndSigningSnapshotShareTheAgreedTermsWithoutPrematurePaymentClaims() {
        String draft = RentalAgreementText.draft(contract);
        assertTrue(draft.contains("DỰ THẢO") && draft.contains("YC-123"));
        assertFalse(draft.contains("Mã giao dịch"));
        assertNull(contract.getDocumentHash());
        assertNull(contract.getDocumentContent());
        DepositFinalizer.apply(contract, room, "VNPAY-TEST");
        String signedText = contract.getDocumentContent();
        for (String text : new String[] {draft, signedText}) {
            for (String value : new String[]{"Nguyễn Văn A", "Trần Thị B", "12 Đường Mẫu, Phường 2, Quận 5",
                    "26,5 m²", "Ban công, Wifi", "4.250.000 đồng", "3.500.000 đồng", "ngày 8 hằng tháng",
                    "01/03/2030", "28/02/2031", "- Hai người ở.\n- Gửi một xe máy.", "Hao mòn tự nhiên"}) {
                assertTrue(text.contains(value), value);
            }
            for (int n = 1; n <= 12; n++) assertTrue(text.contains("\nĐiều " + n + ". "));
            assertFalse(text.contains("null") || text.contains("PHỤ LỤC II") || text.contains("hoàn trả lại 100%"));
        }
        assertTrue(signedText.contains("VNPAY-TEST") && signedText.contains(contract.getContractCode()));
        assertTrue(signedText.contains("hoàn tất ký trước") && !signedText.contains("DỰ THẢO"));
        assertEquals(ContractDocument.hash(signedText), contract.getDocumentHash());
        room.setTitle("Tên mới");
        assertFalse(contract.getDocumentContent().contains("Tên mới"));
        assertThrows(IllegalArgumentException.class, () -> RentalAgreementText.draft(contract));
    }

    @Test void unknownRoomInformationDoesNotBecomeACertificationOfCondition() {
        room.setAmenities(null);
        room.setArea(null);
        room.setWard(" ");
        contract.setTerms(" ");
        String text = RentalAgreementText.draft(contract);
        assertTrue(text.contains("12 Đường Mẫu, Quận 5, TP. Hồ Chí Minh"));
        assertTrue(text.contains("Chưa có danh mục") && text.contains("Không có thỏa thuận bổ sung."));
        assertFalse(text.contains("hoạt động tốt") || text.contains("Tiện ích cơ bản"));
    }

    @Test void everyDraftPageIsIdentifiedAndTheSnapshotContainsEveryClause() throws Exception {
        var pdf = new ContractPdfSigner();
        try (var draft = Loader.loadPDF(pdf.renderDraft(contract))) {
            assertTrue(draft.getSignatureDictionaries().isEmpty());
            assertTrue(draft.getNumberOfPages() > 1);
            var reader = new PDFTextStripper();
            for (int page = 1; page <= draft.getNumberOfPages(); page++) {
                reader.setStartPage(page);
                reader.setEndPage(page);
                String text = reader.getText(draft);
                assertTrue(text.contains("DỰ THẢO - CHƯA XÁC NHẬN") && text.contains("Mã yêu cầu YC-123"));
            }
        }
        DepositFinalizer.apply(contract, room, "VNPAY-TEST");
        try (var document = Loader.loadPDF(pdf.render(contract.getContractCode(), contract.getDocumentContent(), false))) {
            var text = new PDFTextStripper().getText(document);
            assertFalse(text.contains("DỰ THẢO"));
            assertTrue(text.contains("Wifi"));
            for (int n = 1; n <= 12; n++) assertTrue(text.contains("Điều " + n + ". "));
            assertTrue(text.contains("BÊN A") && text.contains("BÊN B"));
        }
    }
}
