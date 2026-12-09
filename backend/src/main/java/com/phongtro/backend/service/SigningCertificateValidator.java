package com.phongtro.backend.service;

import com.phongtro.backend.config.VnptSmartCaProperties;
import com.phongtro.backend.exception.*;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.bouncycastle.asn1.ASN1OctetString;
import org.bouncycastle.asn1.x509.AccessDescription;
import org.bouncycastle.asn1.x509.AuthorityInformationAccess;
import org.bouncycastle.asn1.x509.Extension;
import org.springframework.stereotype.Service;
import java.io.*;
import java.nio.charset.StandardCharsets;
import java.nio.file.*;
import java.security.cert.*;
import java.time.Instant;
import java.util.*;

@Service @RequiredArgsConstructor @Slf4j
public class SigningCertificateValidator {
    private enum FailureReason {
        MALFORMED_CERTIFICATE,
        CERTIFICATE_VALIDITY,
        KEY_POLICY,
        SERIAL_MISMATCH,
        IDENTITY_MISMATCH,
        TRUST_CONFIGURATION,
        TRUST_CHAIN,
        CERTIFICATE_REVOKED,
        REVOCATION_UNAVAILABLE,
        REVOCATION_CHECK_FAILED
    }

    private final VnptSmartCaProperties config;
    public X509Certificate validate(String pem, String chainPem, String serial, String identity) {
        FailureReason failure = FailureReason.MALFORMED_CERTIFICATE;
        try {
            X509Certificate leaf = parse(pem);
            failure = FailureReason.CERTIFICATE_VALIDITY;
            leaf.checkValidity();
            failure = FailureReason.KEY_POLICY;
            if (!"RSA".equalsIgnoreCase(leaf.getPublicKey().getAlgorithm())) throw new GeneralCertificateException();
            if (((java.security.interfaces.RSAPublicKey)leaf.getPublicKey()).getModulus().bitLength()<2048) throw new GeneralCertificateException();
            if (leaf.getBasicConstraints() >= 0) throw new GeneralCertificateException();
            boolean[] usage = leaf.getKeyUsage();
            if (usage == null || !(usage[0] || usage.length > 1 && usage[1])) throw new GeneralCertificateException();
            failure = FailureReason.SERIAL_MISMATCH;
            if (!normalizeSerial(leaf.getSerialNumber().toString(16)).equals(normalizeSerial(serial))) throw new GeneralCertificateException();
            failure = FailureReason.IDENTITY_MISMATCH;
            boolean matchesIdentity = Arrays.stream(org.bouncycastle.asn1.x500.X500Name.getInstance(leaf.getSubjectX500Principal().getEncoded()).getRDNs())
                    .flatMap(r -> Arrays.stream(r.getTypesAndValues()))
                    .filter(a -> Set.of("0.9.2342.19200300.100.1.1", "2.5.4.5", "2.5.4.45").contains(a.getType().getId()))
                    .map(a -> org.bouncycastle.asn1.x500.style.IETFUtils.valueToString(a.getValue()))
                    .anyMatch(value -> identity!=null && !identity.isBlank() && (value.equals(identity) || value.endsWith(":" + identity)));
            if (!matchesIdentity) throw new GeneralCertificateException();
            failure = FailureReason.TRUST_CONFIGURATION;
            if (config.getTrustedCertificatesPem().isBlank())
                throw reject(failure, "Máy chủ chưa cấu hình chứng thư CA tin cậy để kiểm tra chữ ký SmartCA.");
            Set<TrustAnchor> anchors = trustedAuthorities();
            failure = FailureReason.TRUST_CHAIN;
            var factory = CertificateFactory.getInstance("X.509");
            var certificates = new ArrayList<java.security.cert.Certificate>(); certificates.add(leaf);
            if (chainPem != null && !chainPem.isBlank()) certificates.addAll(factory.generateCertificates(new ByteArrayInputStream(chainPem.getBytes(StandardCharsets.US_ASCII))));
            var selector = new X509CertSelector(); selector.setCertificate(leaf);
            var build = new PKIXBuilderParameters(anchors, selector);
            build.setDate(Date.from(Instant.now())); build.setRevocationEnabled(false);
            build.addCertStore(CertStore.getInstance("Collection", new CollectionCertStoreParameters(certificates)));
            var path = ((PKIXCertPathBuilderResult) CertPathBuilder.getInstance("PKIX").build(build)).getCertPath();
            if (config.mustCheckRevocation()) {
                failure = FailureReason.REVOCATION_CHECK_FAILED;
                var validator = CertPathValidator.getInstance("PKIX");
                var parameters = new PKIXParameters(anchors); parameters.setRevocationEnabled(false);
                var checker = (PKIXRevocationChecker) validator.getRevocationChecker();
                checker.setOptions(Set.of());
                parameters.addCertPathChecker(checker);
                try {
                    validator.validate(path, parameters);
                } catch (CertPathValidatorException ex) {
                    if (!config.isHostedUat() || path.getCertificates().size() != 1 || !revocationStatusUnavailable(ex)) {
                        throw ex;
                    }
                    log.warn("SmartCA Demo: proceeding with undetermined revocation status for a test certificate");
                }
            }
            return leaf;
        } catch (AppException ex) { throw ex; }
        catch (CertPathValidatorException ex) {
            if (ex.getReason() == CertPathValidatorException.BasicReason.REVOKED)
                throw reject(FailureReason.CERTIFICATE_REVOKED);
            if (ex.getReason() == CertPathValidatorException.BasicReason.UNDETERMINED_REVOCATION_STATUS)
                throw reject(FailureReason.REVOCATION_UNAVAILABLE);
            throw reject(failure);
        } catch (Exception ex) { throw reject(failure); }
    }

    private static boolean revocationStatusUnavailable(CertPathValidatorException ex) {
        if (ex.getReason() == CertPathValidatorException.BasicReason.UNDETERMINED_REVOCATION_STATUS) return true;
        if (ex.getReason() != CertPathValidatorException.BasicReason.UNSPECIFIED
                || ex.getCertPath() == null || ex.getIndex() < 0) return false;
        var certificate = (X509Certificate) ex.getCertPath().getCertificates().get(ex.getIndex());
        if (certificate.getExtensionValue(Extension.cRLDistributionPoints.getId()) != null) return false;
        byte[] aia = certificate.getExtensionValue(Extension.authorityInfoAccess.getId());
        return aia == null || Arrays.stream(AuthorityInformationAccess.getInstance(
                ASN1OctetString.getInstance(aia).getOctets()).getAccessDescriptions())
                .noneMatch(description -> AccessDescription.id_ad_ocsp.equals(description.getAccessMethod()));
    }

    private static AppException reject(FailureReason reason) {
        if (reason == FailureReason.REVOCATION_UNAVAILABLE || reason == FailureReason.REVOCATION_CHECK_FAILED) {
            log.warn("SmartCA signing certificate validation failed: reason={}", reason);
            return new AppException(ErrorCode.SMARTCA_REVOCATION_UNAVAILABLE);
        }
        if (reason == FailureReason.CERTIFICATE_REVOKED) {
            return reject(reason, "Chứng thư SmartCA đã bị thu hồi. Vui lòng chọn chứng thư khác còn hiệu lực.");
        }
        return reject(reason,
                "Chưa xác minh được chứng thư: cần đúng người ký, còn hạn, chuỗi CA tin cậy và trạng thái thu hồi hợp lệ.");
    }

    private static AppException reject(FailureReason reason, String message) {
        log.warn("SmartCA signing certificate validation failed: reason={}", reason);
        return new AppException(ErrorCode.OPERATION_NOT_ALLOWED, message);
    }

    public boolean hasTrustedAuthorities() {
        try { trustedAuthorities(); return true; } catch (Exception ex) { return false; }
    }
    private Set<TrustAnchor> trustedAuthorities() throws IOException, CertificateException {
        Set<TrustAnchor> anchors = new HashSet<>();
        if (!config.hasValidHostedUatConfiguration() || config.isTrustedCaUatOnly() && !config.canUseUatAuthority())
            throw new GeneralCertificateException();
        Set<String> pins = new HashSet<>();
        if (config.getTrustedCaSha256()!=null && !config.getTrustedCaSha256().isBlank()) {
            for (String pin : config.getTrustedCaSha256().replace(":", "").trim().split("[,;\\s]+")) {
                if (!pin.matches("[0-9a-fA-F]{64}")) throw new GeneralCertificateException();
                pins.add(pin.toUpperCase(Locale.ROOT));
            }
        }
        if (config.getTrustedCertificatesPem()==null || config.getTrustedCertificatesPem().isBlank()) throw new GeneralCertificateException();
        try (var input = Files.newInputStream(Path.of(config.getTrustedCertificatesPem()))) {
            for (var certificate : CertificateFactory.getInstance("X.509").generateCertificates(input)) {
                var root=(X509Certificate)certificate;
                root.checkValidity();
                boolean[] usage=root.getKeyUsage();
                if (root.getBasicConstraints()<0 || usage!=null && (usage.length<=5 || !usage[5])) throw new GeneralCertificateException();
                if (!pins.isEmpty()) {
                    try {
                        String fingerprint=HexFormat.of().withUpperCase().formatHex(java.security.MessageDigest.getInstance("SHA-256").digest(root.getEncoded()));
                        if (!pins.contains(fingerprint)) throw new GeneralCertificateException();
                    } catch (java.security.NoSuchAlgorithmException ex) { throw new CertificateException(ex); }
                }
                anchors.add(new TrustAnchor(root,null));
            }
        }
        if (anchors.isEmpty()) throw new GeneralCertificateException();
        return anchors;
    }
    public static X509Certificate parse(String data) throws CertificateException {
        if (data == null || data.isBlank()) throw new CertificateException();
        byte[] bytes = data.contains("BEGIN CERTIFICATE") ? data.getBytes(StandardCharsets.US_ASCII) : Base64.getMimeDecoder().decode(data);
        return (X509Certificate) CertificateFactory.getInstance("X.509").generateCertificate(new ByteArrayInputStream(bytes));
    }
    public static String pem(String data) {
        if (data == null || data.isBlank()) return "";
        if (data.contains("BEGIN CERTIFICATE")) return data.trim() + "\n";
        return "-----BEGIN CERTIFICATE-----\n" + data.replaceAll("\\s", "") + "\n-----END CERTIFICATE-----\n";
    }
    public static String normalizeSerial(String serial) {
        if (serial == null) return "";
        return serial.trim().replace(":", "").replaceFirst("^0+(?!$)", "").toLowerCase(Locale.ROOT);
    }
    private static class GeneralCertificateException extends CertificateException {}
}
