package com.phongtro.backend.service;
import com.phongtro.backend.exception.AppException;
import org.apache.pdfbox.Loader;
import org.apache.pdfbox.text.PDFTextStripper;
import org.junit.jupiter.api.*;
import java.time.Instant;
import java.util.Arrays;
import static org.junit.jupiter.api.Assertions.*;

class ContractPdfSignerTest {
    static SigningTestCertificates.Identity root,tenant,owner;
    ContractPdfSigner pdf=new ContractPdfSigner();
    @BeforeAll static void keys() throws Exception { root=SigningTestCertificates.root(); tenant=SigningTestCertificates.leaf(root,"TEST-TENANT",2); owner=SigningTestCertificates.leaf(root,"TEST-OWNER",3); }
    byte[] base() { return pdf.render("HD-TEST","Hợp đồng thuê phòng\nGiá thuê: 4.000.000 đồng\nĐịa chỉ: Bình Thạnh",false); }
    byte[] signed(byte[] input,SigningTestCertificates.Identity signer) throws Exception {
        var prepared=pdf.prepare(input,signer.certificate(),Instant.now());
        return pdf.complete(prepared.pdf(),prepared.attributes(),SigningTestCertificates.sign(signer,prepared.attributes()),signer.certificate(),SigningTestCertificates.pem(root.certificate()));
    }
    @Test void readableVietnameseIsEmbeddedInPdf() throws Exception {
        try(var doc=Loader.loadPDF(base())) { assertTrue(new PDFTextStripper().getText(doc).contains("Giá thuê: 4.000.000 đồng")); }
    }
    @Test void longAgreementKeepsAllClausesAndShowsPageNumbersAndSandboxStatus() throws Exception {
        String longReference = "ABCDEFGHIJ".repeat(14);
        var content = new StringBuilder("HỢP ĐỒNG THUÊ NHÀ Ở (PHÒNG TRỌ)\n");
        for (int i = 1; i <= 60; i++) content.append("Dòng ").append(i).append(" - Bên thuê xác nhận điều khoản.\n");
        content.append("Điều 12. Điều khoản cuối\n").append(longReference);

        try (var doc = Loader.loadPDF(pdf.render("HD-TEST", content.toString(), true))) {
            int pageCount = doc.getNumberOfPages();
            assertTrue(pageCount > 1);
            var extractor = new PDFTextStripper();
            var text = extractor.getText(doc);
            for (int i = 1; i <= 60; i++) assertTrue(text.contains("Dòng " + i + " - Bên thuê xác nhận điều khoản."));
            assertTrue(text.contains("Điều 12. Điều khoản cuối"));
            assertTrue(text.replaceAll("\\s+", "").contains(longReference));
            for (int i = 1; i <= pageCount; i++) {
                extractor.setStartPage(i);
                extractor.setEndPage(i);
                String page = extractor.getText(doc);
                assertTrue(page.contains("Trang " + i + " / " + pageCount));
                assertTrue(page.contains("BẢN MÔ PHỎNG - KHÔNG CHỨA CHỮ KÝ SỐ SMARTCA THẬT"));
            }
        }
    }
    @Test void twoIncrementalSignaturesPreserveBothCryptographicProofs() throws Exception {
        byte[] first=signed(base(),tenant); assertEquals(1,pdf.verifyAll(first));
        byte[] both=signed(first,owner); assertEquals(2,pdf.verifyAll(both));
        assertTrue(both.length>first.length);
        java.nio.file.Files.write(java.nio.file.Path.of("target/smartca-test-two-signatures.pdf"),both);
    }
    @Test void forgedSignatureCannotBeInserted() throws Exception {
        var p=pdf.prepare(base(),tenant.certificate(),Instant.now());
        assertThrows(AppException.class,()->pdf.complete(p.pdf(),p.attributes(),SigningTestCertificates.sign(owner,p.attributes()),tenant.certificate(),""));
    }
    @Test void modifiedPdfIsRejectedEvenWithAnOtherwiseValidRemoteSignature() throws Exception {
        var p=pdf.prepare(base(),tenant.certificate(),Instant.now()); byte[] altered=p.pdf().clone(); altered[7]=altered[7]=='7'?(byte)'6':(byte)'7';
        assertThrows(AppException.class,()->pdf.complete(altered,p.attributes(),SigningTestCertificates.sign(tenant,p.attributes()),tenant.certificate(),""));
    }
    @Test void appendedUnsignedRevisionDoesNotPassIntegrityCheck() throws Exception {
        byte[] signed=signed(base(),tenant); byte[] appended=Arrays.copyOf(signed,signed.length+1); appended[appended.length-1]='\n';
        assertThrows(AppException.class,()->pdf.verifyAll(appended));
    }
}
