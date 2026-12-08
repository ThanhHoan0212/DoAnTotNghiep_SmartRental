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
