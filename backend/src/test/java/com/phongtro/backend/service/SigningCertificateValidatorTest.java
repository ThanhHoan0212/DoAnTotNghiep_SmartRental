package com.phongtro.backend.service;
import com.phongtro.backend.config.VnptSmartCaProperties;
import com.phongtro.backend.exception.AppException;
import com.phongtro.backend.exception.ErrorCode;
import com.sun.net.httpserver.HttpServer;
import org.bouncycastle.asn1.x500.X500Name;
import org.bouncycastle.asn1.x509.*;
import org.bouncycastle.cert.jcajce.JcaX509CertificateConverter;
import org.bouncycastle.cert.jcajce.JcaX509v3CertificateBuilder;
import org.bouncycastle.operator.jcajce.JcaContentSignerBuilder;
import org.junit.jupiter.api.*;
import org.junit.jupiter.api.extension.ExtendWith;
import org.junit.jupiter.api.io.TempDir;
import org.springframework.boot.test.system.CapturedOutput;
import org.springframework.boot.test.system.OutputCaptureExtension;
import java.net.InetSocketAddress;
import java.nio.file.*;
import static org.junit.jupiter.api.Assertions.*;

@ExtendWith(OutputCaptureExtension.class)
class SigningCertificateValidatorTest {
    @TempDir Path temp;
    static SigningTestCertificates.Identity root,leaf;
    @BeforeAll static void keys() throws Exception { root=SigningTestCertificates.root(); leaf=SigningTestCertificates.leaf(root,"TEST-IDENTITY",7); }
    SigningCertificateValidator validator(SigningTestCertificates.Identity trusted) throws Exception {
        return validator(trusted, false);
    }
    SigningCertificateValidator validator(SigningTestCertificates.Identity trusted, boolean checkRevocation) throws Exception {
        Path file=temp.resolve("ca.pem"); Files.writeString(file,SigningTestCertificates.pem(trusted.certificate()));
        var config=new VnptSmartCaProperties(); config.setTrustedCertificatesPem(file.toString()); config.setRevocationEnabled(checkRevocation);
        return new SigningCertificateValidator(config);
    }
    @Test void validCertificateRequiresPinnedRootAndMatchingIdentityAndSerial() throws Exception {
        assertEquals(leaf.certificate(),validator(root).validate(SigningTestCertificates.pem(leaf.certificate()),SigningTestCertificates.pem(root.certificate()),"07","TEST-IDENTITY"));
    }
    @Test void wrongIdentityOrSerialNeverPassesAndLogsOnlyTheFailureReason(CapturedOutput output) throws Exception {
        var validator=validator(root);
        String pem = SigningTestCertificates.pem(leaf.certificate());
        String wrongIdentity = "SYNTHETIC-WRONG-IDENTITY";
        String wrongSerial = "9999abcdef";
        var identityError = assertThrows(AppException.class, () -> validator.validate(pem, "", "7", wrongIdentity));
        var serialError = assertThrows(AppException.class, () -> validator.validate(pem, "", wrongSerial, "TEST-IDENTITY"));
        assertEquals(identityError.getMessage(), serialError.getMessage());
        assertTrue(output.getAll().contains("reason=IDENTITY_MISMATCH"));
        assertTrue(output.getAll().contains("reason=SERIAL_MISMATCH"));
        for (String certificateDetail : new String[]{wrongIdentity, wrongSerial, "TEST-IDENTITY", "Test Signer", "BEGIN CERTIFICATE"}) {
            assertFalse(output.getAll().contains(certificateDetail));
            assertFalse(identityError.getMessage().contains(certificateDetail));
        }
    }
    @Test void providerSuppliedRootDoesNotBecomeTrusted(CapturedOutput output) throws Exception {
        var unrelated=SigningTestCertificates.root(); var validator=validator(unrelated);
        assertThrows(AppException.class,()->validator.validate(SigningTestCertificates.pem(leaf.certificate()),SigningTestCertificates.pem(root.certificate()),"7","TEST-IDENTITY"));
        assertTrue(output.getAll().contains("reason=TRUST_CHAIN"));
    }
    @Test void caCertificateIsRejectedAsSigningKey(CapturedOutput output) throws Exception {
        var validator = validator(root);
        assertThrows(AppException.class, () -> validator.validate(SigningTestCertificates.pem(root.certificate()), "", "1", "TEST-IDENTITY"));
        assertTrue(output.getAll().contains("reason=KEY_POLICY"));
    }
    @Test void unavailableRevocationStatusStillRejectsTheCertificate(CapturedOutput output) throws Exception {
        var validator = validator(root, true);
        var responder = HttpServer.create(new InetSocketAddress("127.0.0.1", 0), 0);
        responder.createContext("/ocsp", exchange -> {
            try (exchange) { exchange.sendResponseHeaders(503, -1); }
        });
        responder.start();
        try {
            String ocspUrl = "http://127.0.0.1:" + responder.getAddress().getPort() + "/ocsp";
            var original = leaf.certificate();
            var builder = new JcaX509v3CertificateBuilder(root.certificate(), original.getSerialNumber(),
                    original.getNotBefore(), original.getNotAfter(), X500Name.getInstance(original.getSubjectX500Principal().getEncoded()), original.getPublicKey());
            builder.addExtension(Extension.basicConstraints, true, new BasicConstraints(false));
            builder.addExtension(Extension.keyUsage, true, new KeyUsage(KeyUsage.digitalSignature));
            builder.addExtension(Extension.authorityInfoAccess, false,
                    new AuthorityInformationAccess(AccessDescription.id_ad_ocsp, new GeneralName(GeneralName.uniformResourceIdentifier, ocspUrl)));
            var certificate = new JcaX509CertificateConverter().getCertificate(builder.build(new JcaContentSignerBuilder("SHA256withRSA").build(root.key().getPrivate())));
            var failure = assertThrows(AppException.class, () -> validator.validate(SigningTestCertificates.pem(certificate), "", "7", "TEST-IDENTITY"));
            assertEquals(ErrorCode.SMARTCA_REVOCATION_UNAVAILABLE, failure.getErrorCode());
            assertTrue(failure.getMessage().contains("trạng thái thu hồi"));
            assertTrue(output.getAll().contains("reason=REVOCATION_UNAVAILABLE"));
            assertFalse(output.getAll().contains(ocspUrl));
            assertFalse(failure.getMessage().contains(ocspUrl));

            var demo=new VnptSmartCaProperties();
            var environment=new org.springframework.mock.env.MockEnvironment();
            environment.setActiveProfiles("prod");
            demo.setEnvironment(environment);
            demo.setHostedUatEnabled(true);
            demo.setTrustedCaUatOnly(true);
            demo.setTrustedCertificatesPem(temp.resolve("ca.pem").toString());
            demo.setTrustedCaSha256(java.util.HexFormat.of().formatHex(
                    java.security.MessageDigest.getInstance("SHA-256").digest(root.certificate().getEncoded())));
            var demoValidator=new SigningCertificateValidator(demo);
            assertEquals(certificate,demoValidator.validate(SigningTestCertificates.pem(certificate),"","7","TEST-IDENTITY"));
            assertEquals(leaf.certificate(),demoValidator.validate(SigningTestCertificates.pem(leaf.certificate()),"","7","TEST-IDENTITY"));
            assertTrue(output.getAll().contains("SmartCA Demo: proceeding with undetermined revocation status"));
        } finally {
            responder.stop(0);
        }
    }
    @Test void productionCannotDisableRevocationOrEnableSandbox() {
        var config=new VnptSmartCaProperties(); var env=new org.springframework.mock.env.MockEnvironment(); env.setActiveProfiles("prod"); config.setEnvironment(env);
        config.setRevocationEnabled(false); config.setSandboxMode(true);
        assertTrue(config.mustCheckRevocation()); assertFalse(config.isSandboxMode());
    }
    @Test void serialNumberIdentityAndMultiValuedRdnsAreDecodedFromCertificateOids() throws Exception {
        var validator=validator(root);
        for (String subject : new String[]{"CN=Test,SERIALNUMBER=CCCD:TEST-IDENTITY", "CN=Test+UID=CCCD:TEST-IDENTITY"}) {
            var identity=SigningTestCertificates.leafWithSubject(root,subject,8);
            assertEquals(identity.certificate(),validator.validate(SigningTestCertificates.pem(identity.certificate()),"","8","TEST-IDENTITY"));
        }
    }
    @Test void trustConfigurationRequiresValidCaCertificatesRatherThanAnyExistingFile() throws Exception {
        assertTrue(validator(root).hasTrustedAuthorities());
        assertFalse(validator(leaf).hasTrustedAuthorities());
        var config=new VnptSmartCaProperties(); assertFalse(new SigningCertificateValidator(config).hasTrustedAuthorities());
        var malformed=temp.resolve("malformed.pem"); Files.writeString(malformed,"invalid"); config.setTrustedCertificatesPem(malformed.toString());
        assertFalse(new SigningCertificateValidator(config).hasTrustedAuthorities());
    }
    @Test void pinnedCaRejectsReplacementAndMalformedFingerprints() throws Exception {
        Path file=temp.resolve("pinned.pem"); Files.writeString(file,SigningTestCertificates.pem(root.certificate()));
        var config=new VnptSmartCaProperties(); config.setTrustedCertificatesPem(file.toString());
        String fingerprint=java.util.HexFormat.of().formatHex(java.security.MessageDigest.getInstance("SHA-256").digest(root.certificate().getEncoded()));
        config.setTrustedCaSha256(fingerprint); var validator=new SigningCertificateValidator(config);
        assertTrue(validator.hasTrustedAuthorities());
        Files.writeString(file,SigningTestCertificates.pem(SigningTestCertificates.root().certificate()));
        assertFalse(validator.hasTrustedAuthorities());
        config.setTrustedCaSha256("not-a-sha256-fingerprint"); assertFalse(validator.hasTrustedAuthorities());
    }
    @Test void uatOnlyCaCannotBeUsedWithProductionGatewayOrProfile() throws Exception {
        Path file=temp.resolve("uat-only.pem"); Files.writeString(file,SigningTestCertificates.pem(root.certificate()));
        var config=new VnptSmartCaProperties(); config.setTrustedCertificatesPem(file.toString()); config.setTrustedCaUatOnly(true);
        var validator=new SigningCertificateValidator(config); assertFalse(validator.hasTrustedAuthorities());
        config.setTrustedCaSha256(java.util.HexFormat.of().formatHex(java.security.MessageDigest.getInstance("SHA-256").digest(root.certificate().getEncoded())));
        assertTrue(validator.hasTrustedAuthorities());
        config.setBaseUrl("https://gwsca.vnpt.vn/sca/sp769"); assertFalse(validator.hasTrustedAuthorities());
        config.setBaseUrl("https://rmgateway.vnptit.vn/sca/sp769");
        var env=new org.springframework.mock.env.MockEnvironment(); env.setActiveProfiles("prod"); config.setEnvironment(env);
        assertFalse(validator.hasTrustedAuthorities());
    }
}
