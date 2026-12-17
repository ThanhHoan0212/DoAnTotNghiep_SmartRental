package com.phongtro.backend.service;

import com.phongtro.backend.exception.*;
import com.phongtro.backend.entity.Contract;
import org.apache.pdfbox.Loader;
import org.apache.pdfbox.pdmodel.interactive.digitalsignature.*;
import org.bouncycastle.asn1.*;
import org.bouncycastle.asn1.cms.*;
import org.bouncycastle.asn1.ess.*;
import org.bouncycastle.asn1.nist.NISTObjectIdentifiers;
import org.bouncycastle.asn1.pkcs.PKCSObjectIdentifiers;
import org.bouncycastle.asn1.x500.X500Name;
import org.bouncycastle.asn1.x509.AlgorithmIdentifier;
import org.bouncycastle.cms.*;
import org.bouncycastle.cms.jcajce.JcaSimpleSignerInfoVerifierBuilder;
import org.bouncycastle.cert.X509CertificateHolder;
import org.springframework.stereotype.Service;
import java.io.*;
import java.nio.charset.StandardCharsets;
import java.security.*;
import java.security.cert.X509Certificate;
import java.time.Instant;
import java.util.*;

@Service
public class ContractPdfSigner {
    public record Prepared(byte[] pdf, byte[] attributes, String hash) {}
    public record SignatureInfo(int count, boolean allVisible) {}
    public byte[] render(String code, String content, boolean sandbox) {
        return render(code, content, sandbox, false);
    }
    public byte[] render(String code, String content, boolean sandbox, boolean hostedUat) {
        return render(code, content, sandbox, hostedUat, null);
    }
    public byte[] renderDraft(Contract contract) {
        var preview = new ContractPdfLayout.Receipt(contract, null, "DỰ THẢO - CHƯA XÁC NHẬN ĐẶT CỌC, CHƯA KÝ");
        return render(contract.getContractCode(), RentalAgreementText.draft(contract), false, false, preview);
    }
    public byte[] renderReceipt(Contract contract, boolean sandbox) {
        var receipt = new ContractPdfLayout.Receipt(contract,
                sandbox ? "Đã ký mô phỏng" : "Đã ghi nhận ký (hồ sơ cũ)",
                sandbox ? null : "BẢN GHI NHẬN LỊCH SỬ KÝ - KHÔNG CÓ CHỮ KÝ SỐ TRONG TỆP NÀY");
        return render(contract.getContractCode(), contract.getDocumentContent(), sandbox, false, receipt);
    }
    public byte[] renderReadingCopy(Contract contract, boolean hostedUat) {
        var receipt = new ContractPdfLayout.Receipt(contract,
                hostedUat ? "Đã ký thử nghiệm · SmartCA UAT" : "Đã ký số trên bản gốc · SmartCA",
                "BẢN ĐỌC" + (hostedUat ? " THỬ NGHIỆM (UAT)" : "") + " - CHỮ KÝ SỐ CHỈ CÓ TRONG PDF GỐC");
        return render(contract.getContractCode(), contract.getDocumentContent(), false, hostedUat, receipt);
    }
    private byte[] render(String code, String content, boolean sandbox, boolean hostedUat, ContractPdfLayout.Receipt receipt) {
        try {
            return new ContractPdfLayout().render(code, content, sandbox, hostedUat, receipt);
        } catch (IOException | IllegalArgumentException ex) {
            throw invalid("Không tạo được PDF hợp đồng. Vui lòng kiểm tra nội dung và font chữ của máy chủ.");
        }
    }
    public Prepared prepare(byte[] pdf, X509Certificate certificate, Instant time) {
        return prepare(pdf, certificate, time, null, null, null, false);
    }
    public Prepared prepare(byte[] pdf, X509Certificate certificate, Instant time, Boolean tenant,
                            String name, String transactionId, boolean uat) {
        try (var doc = Loader.loadPDF(pdf); var options = new SignatureOptions()) {
            var signature = new PDSignature(); signature.setFilter(PDSignature.FILTER_ADOBE_PPKLITE);
            signature.setSubFilter(PDSignature.SUBFILTER_ETSI_CADES_DETACHED);
            signature.setName(certificate.getSubjectX500Principal().getName()); signature.setReason("Xác nhận nội dung hợp đồng thuê phòng");
            var calendar = Calendar.getInstance(TimeZone.getTimeZone("UTC")); calendar.setTime(Date.from(time)); signature.setSignDate(calendar);
            options.setPage(doc.getNumberOfPages() - 1);
            options.setPreferredSignatureSize(32768); doc.addSignature(signature, options);
            if (tenant != null) {
                var field = doc.getSignatureFields().stream()
                        .filter(f -> f.getSignature() != null && f.getSignature().getCOSObject() == signature.getCOSObject())
                        .findFirst().orElseThrow();
                ContractPdfLayout.showSignature(doc, field, tenant, name, transactionId, uat);
            }
            var output = new ByteArrayOutputStream();
            var signing = doc.saveIncrementalForExternalSigning(output);
            byte[] digest; try (var content = signing.getContent()) { digest = sha256(content.readAllBytes()); }
            var attributes = new ASN1EncodableVector();
            attributes.add(new Attribute(CMSAttributes.contentType, new DERSet(CMSObjectIdentifiers.data)));
            attributes.add(new Attribute(CMSAttributes.messageDigest, new DERSet(new DEROctetString(digest))));
            attributes.add(new Attribute(CMSAttributes.signingTime, new DERSet(new Time(Date.from(time)))));
            attributes.add(new Attribute(PKCSObjectIdentifiers.id_aa_signingCertificateV2,
                    new DERSet(new SigningCertificateV2(new ESSCertIDv2(sha256(certificate.getEncoded()))))));
            byte[] encoded = new DERSet(attributes).getEncoded(ASN1Encoding.DER);
            signing.setSignature(new byte[0]);
            return new Prepared(output.toByteArray(), encoded, hex(sha256(encoded)));
        } catch (Exception ex) { throw invalid("Không chuẩn bị được tài liệu PDF để ký."); }
    }
    public byte[] complete(byte[] prepared, byte[] attributes, String signatureBase64, X509Certificate certificate, String chainPem) {
        try {
            byte[] signature = Base64.getDecoder().decode(signatureBase64);
            var verifier = Signature.getInstance("SHA256withRSA"); verifier.initVerify(certificate); verifier.update(attributes);
            if (!verifier.verify(signature)) throw new GeneralSecurityException("Invalid remote signature");
            int[] range;
            try (var doc = Loader.loadPDF(prepared)) { var entries = doc.getSignatureDictionaries(); range = entries.get(entries.size()-1).getByteRange(); }
            checkRange(range, prepared.length, true);
            byte[] content = signedContent(prepared, range);
            var set = ASN1Set.getInstance(attributes);
            var table = new AttributeTable(set);
            byte[] expectedDigest = ASN1OctetString.getInstance(table.get(CMSAttributes.messageDigest).getAttrValues().getObjectAt(0)).getOctets();
            if (!MessageDigest.isEqual(expectedDigest, sha256(content))) throw new GeneralSecurityException("PDF changed");
            var digestAlgorithm = new AlgorithmIdentifier(NISTObjectIdentifiers.id_sha256);
            var signer = new SignerInfo(new SignerIdentifier(new IssuerAndSerialNumber(
                    X500Name.getInstance(certificate.getIssuerX500Principal().getEncoded()), certificate.getSerialNumber())),
                    digestAlgorithm, set, new AlgorithmIdentifier(PKCSObjectIdentifiers.rsaEncryption, DERNull.INSTANCE),
                    new DEROctetString(signature), (ASN1Set) null);
            var certificates = new ASN1EncodableVector(); certificates.add(ASN1Primitive.fromByteArray(certificate.getEncoded()));
            if (chainPem != null && !chainPem.isBlank()) {
                var factory = java.security.cert.CertificateFactory.getInstance("X.509");
                for (var chain : factory.generateCertificates(new ByteArrayInputStream(chainPem.getBytes(StandardCharsets.US_ASCII))))
                    certificates.add(ASN1Primitive.fromByteArray(chain.getEncoded()));
            }
            byte[] cms = new ContentInfo(CMSObjectIdentifiers.signedData, new SignedData(new DERSet(digestAlgorithm),
                    new ContentInfo(CMSObjectIdentifiers.data, null), new DERSet(certificates), null, new DERSet(signer))).getEncoded(ASN1Encoding.DER);
            int start = range[1] + 1, end = range[2] - 1;
            byte[] encoded = hex(cms).getBytes(StandardCharsets.US_ASCII);
            if (prepared[start-1] != '<' || prepared[end] != '>' || encoded.length > end - start) throw new GeneralSecurityException();
            byte[] result = prepared.clone(); Arrays.fill(result, start, end, (byte) '0'); System.arraycopy(encoded, 0, result, start, encoded.length);
            verifyAll(result); return result;
        } catch (Exception ex) { throw invalid("Chữ ký không khớp tài liệu hoặc chứng thư. Hợp đồng chưa được ghi nhận ký."); }
    }
    /** Checks every revision's CMS, plus the latest signature covers the entire current PDF. */
    public int verifyAll(byte[] pdf) {
        return inspectSignatures(pdf).count();
    }
    public SignatureInfo inspectSignatures(byte[] pdf) {
        try (var doc = Loader.loadPDF(pdf)) {
            List<PDSignature> signatures = doc.getSignatureDictionaries();
            if (signatures.isEmpty()) throw new GeneralSecurityException();
            int latest = 0;
            for (var signature : signatures) {
                int[] range = signature.getByteRange(); checkRange(range, pdf.length, false);
                latest = Math.max(latest, range[2] + range[3]);
                byte[] cms;
                try (var asn = new ASN1InputStream(signature.getContents(pdf))) { cms = asn.readObject().getEncoded(); }
                var signed = new CMSSignedData(new CMSProcessableByteArray(signature.getSignedContent(pdf)), cms);
                if (signed.getSignerInfos().size() != 1) throw new GeneralSecurityException();
                for (var signer : signed.getSignerInfos().getSigners()) {
                    var holders = signed.getCertificates().getMatches(signer.getSID());
                    if (holders.size() != 1 || !signer.verify(new JcaSimpleSignerInfoVerifierBuilder().build((X509CertificateHolder) holders.iterator().next()))) throw new GeneralSecurityException();
                }
            }
            if (latest != pdf.length) throw new GeneralSecurityException("Unsigned trailing revision");
            // Old originals can contain valid CMS signatures with invisible, zero-sized widgets.
            long visible = doc.getSignatureFields().stream().filter(field -> field.getSignature() != null)
                    .filter(field -> field.getWidgets().stream().anyMatch(widget -> {
                        var box = widget.getRectangle();
                        return box != null && box.getWidth() > 0 && box.getHeight() > 0
                                && !widget.isHidden() && !widget.isNoView() && widget.getNormalAppearanceStream() != null;
                    })).count();
            return new SignatureInfo(signatures.size(), visible == signatures.size());
        } catch (Exception ex) { throw invalid("PDF không vượt qua kiểm tra tính toàn vẹn chữ ký."); }
    }
    private static void checkRange(int[] r, int length, boolean latest) throws GeneralSecurityException {
        if (r == null || r.length != 4 || r[0] != 0 || r[1] <= 0 || r[2] <= r[1] || r[3] < 0
                || (long)r[2]+r[3] > length || latest && r[2]+r[3] != length) throw new GeneralSecurityException();
    }
    private static byte[] signedContent(byte[] pdf, int[] range) throws IOException {
        var out = new ByteArrayOutputStream(); out.write(pdf, 0, range[1]); out.write(pdf, range[2], range[3]); return out.toByteArray();
    }
    public static byte[] sha256(byte[] bytes) { try { return MessageDigest.getInstance("SHA-256").digest(bytes); } catch (NoSuchAlgorithmException ex) { throw new IllegalStateException(ex); } }
    public static String hex(byte[] bytes) { return HexFormat.of().formatHex(bytes); }
    private static AppException invalid(String message) { return new AppException(ErrorCode.OPERATION_NOT_ALLOWED, message); }
}
