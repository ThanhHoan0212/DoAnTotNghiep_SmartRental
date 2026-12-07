package com.phongtro.backend.service.client.impl;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.phongtro.backend.config.VnptSmartCaProperties;
import com.phongtro.backend.dto.smartca.SmartCaCertificateInfo;
import com.phongtro.backend.service.client.VnptSmartCaClient;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.stereotype.Component;
import org.springframework.web.reactive.function.BodyInserters;
import org.springframework.web.reactive.function.client.WebClient;
import org.springframework.web.reactive.function.client.WebClientResponseException;

import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.time.Duration;
import java.time.Instant;
import java.util.*;
import java.util.concurrent.ConcurrentHashMap;

@Slf4j
@Component
@RequiredArgsConstructor
public class VnptSmartCaClientImpl implements VnptSmartCaClient {

    private final VnptSmartCaProperties smartCaProperties;
    private final ObjectMapper objectMapper;

    // Token caching
    private volatile String cachedAccessToken;
    private volatile Instant tokenExpiresAt = Instant.MIN;

    // In-memory registry for pending transactions
    private final Map<String, TxnState> transactionRegistry = new ConcurrentHashMap<>();

    private record TxnState(
            String transactionId,
            String vnptTranCode,
            String userId,
            String userName,
            String docId,
            String dataHash,
            boolean isSandbox,
            boolean isSigned,
            Instant createdAt,
            String signatureValue,
            String certSerial,
            String certSubject
    ) {}

    @Override
    public synchronized String getAccessToken() {
        if (cachedAccessToken != null && Instant.now().isBefore(tokenExpiresAt)) {
            return cachedAccessToken;
        }

        try {
            log.info("Requesting VNPT SmartCA Access Token from {}", smartCaProperties.getAuthUrl());
            WebClient webClient = WebClient.builder()
                    .baseUrl(smartCaProperties.getAuthUrl())
                    .defaultHeader(HttpHeaders.CONTENT_TYPE, MediaType.APPLICATION_FORM_URLENCODED_VALUE)
                    .build();

            String response = webClient.post()
                    .body(BodyInserters.fromFormData("client_id", smartCaProperties.getClientId())
                            .with("client_secret", smartCaProperties.getClientSecret())
                            .with("grant_type", "client_credentials"))
                    .retrieve()
                    .bodyToMono(String.class)
                    .timeout(Duration.ofSeconds(10))
                    .block();

            JsonNode root = objectMapper.readTree(response);
            String token = root.path("access_token").asText();
            int expiresIn = root.path("expires_in").asInt(3600);

            if (token != null && !token.isEmpty()) {
                this.cachedAccessToken = token;
                // Expire 300s earlier for safety
                this.tokenExpiresAt = Instant.now().plusSeconds(Math.max(60, expiresIn - 300));
                log.info("Successfully fetched VNPT SmartCA Access Token (valid for {}s)", expiresIn);
                return token;
            }
        } catch (Exception e) {
            log.error("Failed to obtain VNPT SmartCA Access Token: {}", e.getMessage());
        }

        return null;
    }

    @Override
    public List<SmartCaCertificateInfo> getCertificates(String userId) {
        List<SmartCaCertificateInfo> certs = new ArrayList<>();
        if (userId == null || userId.trim().isEmpty()) {
            return certs;
        }

        try {
            String url = smartCaProperties.getBaseUrl() + "/v1/credentials/get_certificate";
            Map<String, Object> reqBody = new HashMap<>();
            reqBody.put("sp_id", smartCaProperties.getSpId());
            reqBody.put("sp_password", smartCaProperties.getSpPassword());
            reqBody.put("user_id", userId.trim());
            reqBody.put("serial_number", "");
            reqBody.put("transaction_id", "SP_CA_" + UUID.randomUUID().toString().replace("-", "").substring(0, 12));

            log.info("Calling VNPT SmartCA Get Certificate for user [{}] at {}", userId, url);
            WebClient webClient = WebClient.builder()
                    .defaultHeader(HttpHeaders.CONTENT_TYPE, MediaType.APPLICATION_JSON_VALUE)
                    .build();

            String response = webClient.post()
                    .uri(url)
                    .bodyValue(reqBody)
                    .retrieve()
                    .bodyToMono(String.class)
                    .timeout(Duration.ofSeconds(10))
                    .block();

            log.debug("VNPT SmartCA Get Certificate response: {}", response);
            JsonNode root = objectMapper.readTree(response);
            JsonNode dataNode = root.path("data");
            JsonNode certsNode = dataNode.path("user_certificates");

            if (certsNode.isArray()) {
                for (JsonNode cNode : certsNode) {
                    certs.add(SmartCaCertificateInfo.builder()
                            .serialNumber(cNode.path("serial_number").asText())
                            .subject(cNode.path("subject").asText())
                            .issuer(cNode.path("issuer").asText("VNPT-CA"))
                            .validFrom(cNode.path("valid_from").asText())
                            .validTo(cNode.path("valid_to").asText())
                            .status(cNode.path("status").asText("OPERATIONAL"))
                            .build());
                }
            }
        } catch (WebClientResponseException e) {
            log.warn("VNPT SmartCA Get Certificate returned HTTP {}: {}", e.getStatusCode(), e.getResponseBodyAsString());
        } catch (Exception e) {
            log.warn("Error calling VNPT SmartCA Get Certificate: {}", e.getMessage());
        }

        // If no certificate found in VNPT gateway and sandbox mode enabled, provide sandbox certificate
        if (certs.isEmpty() && smartCaProperties.isSandboxMode()) {
            certs.add(SmartCaCertificateInfo.builder()
                    .serialNumber("VNPT-CA-" + Math.abs(userId.hashCode()))
                    .subject("CN=" + userId + ", O=VNPT SmartCA Test, C=VN")
                    .issuer("VNPT-CA Remote Signing Sub-CA")
                    .validFrom(Instant.now().toString())
                    .validTo(Instant.now().plus(Duration.ofDays(365)).toString())
                    .status("OPERATIONAL")
                    .build());
        }

        return certs;
    }

    @Override
    public SmartCaSignInitResult initiateSign(String userId, String userName, String transactionId, String docId, String dataHashHex, String serialNumber) {
        String cleanUserId = userId != null ? userId.trim() : "";
        String txnId = (transactionId != null && !transactionId.isEmpty())
                ? transactionId
                : "SP_CA_" + System.currentTimeMillis();

        if (smartCaProperties.isSandboxMode()) {
            transactionRegistry.put(txnId, new TxnState(txnId, txnId, cleanUserId, userName, docId, dataHashHex,
                    true, false, Instant.now(), null, null, null));
            return new SmartCaSignInitResult(true, txnId, "PENDING_CONFIRMATION", "Đã tạo bước ký thử nghiệm; đây không phải chữ ký số thật.", true);
        }

        // Tự động tra cứu serial chứng thư số nếu chưa truyền
        String resolvedSerial = serialNumber != null ? serialNumber.trim() : "";
        if (resolvedSerial.isEmpty()) {
            List<SmartCaCertificateInfo> certs = getCertificates(cleanUserId);
            if (!certs.isEmpty() && certs.get(0).getSerialNumber() != null
                    && !certs.get(0).getSerialNumber().startsWith("VNPT-CA-")) {
                resolvedSerial = certs.get(0).getSerialNumber();
            }
        }

        String timeStamp = java.time.format.DateTimeFormatter.ofPattern("yyyyMMddHHmmss'Z'")
                .withZone(java.time.ZoneOffset.UTC)
                .format(Instant.now());
        Map<String, Object> reqBody = new HashMap<>();
        reqBody.put("sp_id", smartCaProperties.getSpId());
        reqBody.put("sp_password", smartCaProperties.getSpPassword());
        reqBody.put("user_id", cleanUserId);
        reqBody.put("transaction_id", txnId);
        reqBody.put("transaction_desc", "Ky hop dong thue phong SmartRental - " + (docId != null ? docId : txnId));
        reqBody.put("serial_number", resolvedSerial);
        reqBody.put("time_stamp", timeStamp);

        Map<String, Object> fileItem = new HashMap<>();
        fileItem.put("doc_id", docId);
        fileItem.put("file_type", "pdf");
        fileItem.put("sign_type", "hash");
        fileItem.put("data_to_be_signed", dataHashHex);
        reqBody.put("sign_files", List.of(fileItem));

        boolean isRealSuccess = false;
        String vnptTranCode = txnId;
        String message = "Đang chờ xác nhận từ ứng dụng VNPT SmartCA trên điện thoại";
        String status = "PENDING_CONFIRMATION";

        try {
            // Chuẩn VNPT SmartCA sp769: POST /v1/signatures/sign để đẩy thông báo xác nhận ký về app điện thoại
            String url = smartCaProperties.getBaseUrl() + "/v1/signatures/sign";
            log.info("Calling VNPT SmartCA Sign API at {} for user [{}] txn [{}]", url, cleanUserId, txnId);

            WebClient webClient = WebClient.builder()
                    .defaultHeader(HttpHeaders.CONTENT_TYPE, MediaType.APPLICATION_JSON_VALUE)
                    .build();

            String response = webClient.post()
                    .uri(url)
                    .bodyValue(reqBody)
                    .retrieve()
                    .bodyToMono(String.class)
                    .timeout(Duration.ofSeconds(15))
                    .block();

            log.info("VNPT SmartCA Sign API response: {}", response);
            JsonNode root = objectMapper.readTree(response);
            int statusCode = root.path("status_code").asInt(root.path("status").asInt(-1));
            JsonNode dataNode = root.path("data");

            if (statusCode == 200 || statusCode == 0) {
                isRealSuccess = true;
                String returnedTranCode = dataNode.path("tran_code").asText(
                        dataNode.path("transaction_id").asText(
                                dataNode.path("tran_id").asText("")));
                if (!returnedTranCode.isBlank()) {
                    vnptTranCode = returnedTranCode;
                }
                message = "Yêu cầu ký số đã được gửi tới ứng dụng VNPT SmartCA trên điện thoại (Mã GD: " + vnptTranCode + "). Vui lòng mở app VNPT SmartCA để xác nhận ký.";
            } else {
                String gwMsg = root.path("message").asText("Mã lỗi " + statusCode);
                message = "VNPT SmartCA từ chối yêu cầu (" + statusCode + "): " + gwMsg;
            }
        } catch (WebClientResponseException e) {
            log.warn("VNPT SmartCA Sign returned HTTP {}: {}", e.getStatusCode(), e.getResponseBodyAsString());
            message = "VNPT SmartCA Gateway trả về HTTP " + e.getStatusCode().value() + ": " + e.getResponseBodyAsString();
        } catch (Exception e) {
            log.warn("Error calling VNPT SmartCA Sign: {}", e.getMessage());
            message = "Lỗi kết nối VNPT SmartCA: " + e.getMessage();
        }

        boolean isSandbox = false;
        if (!isRealSuccess) {
            if (smartCaProperties.isSandboxMode()) {
                log.info("VNPT SmartCA returned error or user not found. Falling back to Sandbox Mode for txn [{}]", txnId);
                isSandbox = true;
                message = "Yêu cầu ký số VNPT SmartCA (Sandbox) đã được tạo. (" + message + ")";
                status = "PENDING_CONFIRMATION";
            } else {
                return new SmartCaSignInitResult(false, txnId, "FAILED", message, false);
            }
        }

        // Store transaction state (kèm tran_code từ VNPT để poll trạng thái)
        transactionRegistry.put(txnId, new TxnState(
                txnId, vnptTranCode, cleanUserId, userName, docId, dataHashHex,
                isSandbox, false, Instant.now(), null, resolvedSerial, null
        ));

        return new SmartCaSignInitResult(isRealSuccess || isSandbox, txnId, isRealSuccess || isSandbox ? status : "FAILED", message, isSandbox);
    }

    @Override
    public SmartCaConfirmResult confirmSign(String userId, String userName, String transactionId, String pin, String sad, boolean forceSandbox) {
        TxnState state = transactionRegistry.get(transactionId);
        boolean useSandbox = smartCaProperties.isSandboxMode() && state != null && state.isSandbox();
        if (state == null || !Objects.equals(state.userId(), userId) || (forceSandbox && !useSandbox)
                || (state.isSandbox() && !smartCaProperties.isSandboxMode())) {
            return new SmartCaConfirmResult(false, transactionId, "FAILED", "Giao dịch ký không hợp lệ hoặc đã hết phiên. Vui lòng tạo lại bước ký.", null, null, null);
        }
        if (state.isSigned()) return new SmartCaConfirmResult(true, transactionId, "SIGNED", "Đã xác nhận ký.", state.signatureValue(), state.certSerial(), state.certSubject());

        // 1. Try real VNPT SmartCA confirm API if not purely forced sandbox
        if (!useSandbox) {
            try {
                String url = smartCaProperties.getBaseUrl() + "/v2/signatures/confirm";
                Map<String, Object> reqBody = new HashMap<>();
                reqBody.put("sp_id", smartCaProperties.getSpId());
                reqBody.put("sp_password", smartCaProperties.getSpPassword());
                reqBody.put("user_id", userId != null ? userId.trim() : (state != null ? state.userId() : ""));
                reqBody.put("password", pin != null ? pin.trim() : "");
                reqBody.put("transaction_id", transactionId);
                reqBody.put("sad", sad != null ? sad.trim() : "");

                log.info("Calling VNPT SmartCA Confirm API at {} for txn [{}]", url, transactionId);
                WebClient webClient = WebClient.builder()
                        .defaultHeader(HttpHeaders.CONTENT_TYPE, MediaType.APPLICATION_JSON_VALUE)
                        .build();

                String response = webClient.post()
                        .uri(url)
                        .bodyValue(reqBody)
                        .retrieve()
                        .bodyToMono(String.class)
                        .timeout(Duration.ofSeconds(12))
                        .block();

                log.info("VNPT SmartCA Confirm API response: {}", response);
                JsonNode root = objectMapper.readTree(response);
                int statusCode = root.path("status_code").asInt(root.path("status").asInt(200));

                if (statusCode == 200 || statusCode == 0) {
                    JsonNode dataNode = root.path("data");
                    String sig = dataNode.path("signature").asText(dataNode.path("signatures").asText(""));
                    String certSerial = dataNode.path("serial_number").asText("");
                    String certSubject = "CN=" + (userName != null ? userName : userId) + ", O=VNPT SmartCA, C=VN";

                    if (sig.isBlank() || certSerial.isBlank()) {
                        return new SmartCaConfirmResult(false, transactionId, "PENDING_CONFIRMATION", "Chưa nhận đủ bằng chứng chữ ký từ VNPT SmartCA.", null, null, null);
                    }

                    // Update registry
                    if (state != null) {
                        transactionRegistry.put(transactionId, new TxnState(
                                state.transactionId(), state.vnptTranCode(), state.userId(), state.userName(), state.docId(), state.dataHash(),
                                false, true, state.createdAt(), sig, certSerial, certSubject
                        ));
                    }

                    return new SmartCaConfirmResult(true, transactionId, "SIGNED", "Ký số thành công qua VNPT SmartCA", sig, certSerial, certSubject);
                }
            } catch (WebClientResponseException e) {
                log.warn("VNPT SmartCA Confirm returned HTTP {}: {}", e.getStatusCode(), e.getResponseBodyAsString());
            } catch (Exception e) {
                log.warn("Error calling VNPT SmartCA Confirm: {}", e.getMessage());
            }
        }

        // 2. Fallback to Sandbox confirm if allowed
        if (useSandbox) {
            log.info("Confirming VNPT SmartCA transaction [{}] in Sandbox Mode", transactionId);
            String sig = generateSimulatedSignature(state != null ? state.dataHash() : transactionId);
            String certSerial = "VNPT-CA-" + Math.abs(transactionId.hashCode());
            String certSubject = "CN=" + (userName != null ? userName : (state != null ? state.userName() : "Người dùng VNPT SmartCA")) +
                    ", UID=" + (userId != null ? userId : (state != null ? state.userId() : "CCCD")) +
                    ", O=VNPT-CA Remote Signing, C=VN";

            if (state != null) {
                transactionRegistry.put(transactionId, new TxnState(
                        state.transactionId(), state.vnptTranCode(), state.userId(), state.userName(), state.docId(), state.dataHash(),
                        true, true, state.createdAt(), sig, certSerial, certSubject
                ));
            } else {
                transactionRegistry.put(transactionId, new TxnState(
                        transactionId, transactionId, userId, userName, "DOC-" + transactionId, "HASH-" + transactionId,
                        true, true, Instant.now(), sig, certSerial, certSubject
                ));
            }

            return new SmartCaConfirmResult(true, transactionId, "SIGNED", "Ký số VNPT SmartCA (Sandbox) thành công", sig, certSerial, certSubject);
        }

        return new SmartCaConfirmResult(false, transactionId, "FAILED", "Xác nhận ký số không thành công trên VNPT Gateway", null, null, null);
    }

    @Override
    public SmartCaStatusResult checkSignStatus(String transactionId, String userId, String userName) {
        TxnState state = transactionRegistry.get(transactionId);
        if (state == null || !Objects.equals(state.userId(), userId) || (state.isSandbox() && !smartCaProperties.isSandboxMode())) {
            return new SmartCaStatusResult(false, transactionId, "FAILED", "Giao dịch không hợp lệ hoặc đã hết phiên. Vui lòng tạo lại bước ký.", null, null, null, false);
        }
        if (state.isSandbox() && !state.isSigned()) {
            return new SmartCaStatusResult(true, transactionId, "PENDING_CONFIRMATION", "Đang chờ xác nhận ký thử nghiệm.", null, null, null, false);
        }
        if (state.isSigned()) {
            return new SmartCaStatusResult(
                    true, transactionId, "SIGNED", "Ký số đã hoàn tất",
                    state.signatureValue(), state.certSerial(), state.certSubject(), true
            );
        }

        // Nếu giao dịch đang ở chế độ Sandbox thì không gọi gateway thật khi poll
        if (state != null && state.isSandbox()) {
            return new SmartCaStatusResult(
                    true, transactionId, "PENDING_CONFIRMATION",
                    "Đang chờ xác nhận (Sandbox Mode)",
                    null, null, null, false
            );
        }

        // Call VNPT gateway status API: POST /v1/signatures/sign/{tranCode}/status
        String queryTranCode = (state != null && state.vnptTranCode() != null && !state.vnptTranCode().isBlank())
                ? state.vnptTranCode()
                : transactionId;
        try {
            String url = smartCaProperties.getBaseUrl() + "/v1/signatures/sign/" + queryTranCode + "/status";
            Map<String, Object> reqBody = new HashMap<>();
            reqBody.put("sp_id", smartCaProperties.getSpId());
            reqBody.put("sp_password", smartCaProperties.getSpPassword());
            reqBody.put("transaction_id", transactionId);

            log.info("Checking VNPT SmartCA transaction status at {}", url);

            WebClient webClient = WebClient.builder()
                    .defaultHeader(HttpHeaders.CONTENT_TYPE, MediaType.APPLICATION_JSON_VALUE)
                    .build();

            String response = webClient.post()
                    .uri(url)
                    .bodyValue(reqBody)
                    .retrieve()
                    .bodyToMono(String.class)
                    .timeout(Duration.ofSeconds(10))
                    .block();

            log.info("VNPT SmartCA status response: {}", response);
            JsonNode root = objectMapper.readTree(response);
            int statusCode = root.path("status_code").asInt(root.path("status").asInt(-1));
            JsonNode dataNode = root.path("data");
            String signStatus = dataNode.path("status").asText(dataNode.path("tran_status").asText(""));

            // Trích xuất chữ ký thực từ mảng data.signatures (chuẩn VNPT sp769)
            String sig = dataNode.path("signature").asText("");
            if (sig.isEmpty() && dataNode.path("signatures").isArray() && !dataNode.path("signatures").isEmpty()) {
                JsonNode firstSig = dataNode.path("signatures").get(0);
                sig = firstSig.path("signature_value").asText(firstSig.path("signature").asText(""));
            }

            boolean isCompleted = (statusCode == 200 || statusCode == 0) && (
                    !sig.isEmpty()
                    || "SIGNED".equalsIgnoreCase(signStatus)
                    || "SUCCESS".equalsIgnoreCase(signStatus)
                    || "COMPLETED".equalsIgnoreCase(signStatus)
                    || "DONE".equalsIgnoreCase(signStatus)
            );

            if (isCompleted) {
                String certSerial = dataNode.path("serial_number").asText(
                        (state != null && state.certSerial() != null && !state.certSerial().isBlank())
                                ? state.certSerial()
                                : "");
                String certSubject = "CN=" + (userName != null ? userName : "User") + ", O=VNPT SmartCA, C=VN";

                if (sig.isBlank() || certSerial.isBlank()) {
                    return new SmartCaStatusResult(false, transactionId, "PENDING_CONFIRMATION", "Chưa nhận đủ bằng chứng chữ ký từ VNPT SmartCA.", null, null, null, false);
                }

                if (state != null) {
                    transactionRegistry.put(transactionId, new TxnState(
                            state.transactionId(), state.vnptTranCode(), state.userId(), state.userName(), state.docId(), state.dataHash(),
                            false, true, state.createdAt(), sig, certSerial, certSubject
                    ));
                }

                return new SmartCaStatusResult(true, transactionId, "SIGNED", "Đã ký thành công trên ứng dụng VNPT SmartCA", sig, certSerial, certSubject, true);
            }

            if ("REJECTED".equalsIgnoreCase(signStatus) || "CANCELLED".equalsIgnoreCase(signStatus)
                    || "EXPIRED".equalsIgnoreCase(signStatus) || "FAILED".equalsIgnoreCase(signStatus)) {
                return new SmartCaStatusResult(false, transactionId, "FAILED",
                        "Giao dịch ký số bị từ chối hoặc hết hạn trên ứng dụng VNPT SmartCA (" + signStatus + ")",
                        null, null, null, false);
            }
        } catch (WebClientResponseException e) {
            log.warn("VNPT SmartCA Status check returned HTTP {}: {}", e.getStatusCode(), e.getResponseBodyAsString());
        } catch (Exception e) {
            log.warn("Error calling VNPT SmartCA Status API: {}", e.getMessage());
        }

        // Check if still waiting
        if (state != null) {
            return new SmartCaStatusResult(
                    true, transactionId, state.isSigned() ? "SIGNED" : "PENDING_CONFIRMATION",
                    state.isSigned() ? "Đã ký thành công" : "Đang chờ người dùng mở app VNPT SmartCA để xác nhận",
                    state.signatureValue(), state.certSerial(), state.certSubject(), state.isSigned()
            );
        }

        return new SmartCaStatusResult(false, transactionId, "PENDING_CONFIRMATION", "Đang chờ xác nhận từ VNPT SmartCA", null, null, null, false);
    }

    @Override
    public boolean registerCertificate(String uid, String fullName, String phone, String email) {
        String token = getAccessToken();
        if (token == null) {
            log.warn("Cannot register certificate: Access token is missing");
            return false;
        }

        try {
            Map<String, Object> reqBody = new HashMap<>();
            reqBody.put("uid", uid);
            reqBody.put("email", email);
            reqBody.put("fullName", fullName);
            reqBody.put("loaiGiayTo", "cccd");
            reqBody.put("phone", phone);
            reqBody.put("pricingCode", "19187");

            log.info("Calling VNPT Partner Init to register CTS for user [{}]", uid);
            WebClient webClient = WebClient.builder()
                    .defaultHeader(HttpHeaders.AUTHORIZATION, "Bearer " + token)
                    .defaultHeader(HttpHeaders.CONTENT_TYPE, MediaType.APPLICATION_JSON_VALUE)
                    .build();

            String response = webClient.post()
                    .uri(smartCaProperties.getPartnerInitUrl())
                    .bodyValue(reqBody)
                    .retrieve()
                    .bodyToMono(String.class)
                    .timeout(Duration.ofSeconds(15))
                    .block();

            log.info("VNPT Partner Init response: {}", response);
            return true;
        } catch (Exception e) {
            log.warn("Error registering certificate with VNPT Partner Init: {}", e.getMessage());
            return false;
        }
    }

    private String generateSimulatedSignature(String rawData) {
        try {
            MessageDigest digest = MessageDigest.getInstance("SHA-256");
            byte[] hash = digest.digest((rawData != null ? rawData : UUID.randomUUID().toString()).getBytes(StandardCharsets.UTF_8));
            StringBuilder hexString = new StringBuilder("VNPT-SIG-");
            for (byte b : hash) {
                String hex = Integer.toHexString(0xff & b);
                if (hex.length() == 1) hexString.append('0');
                hexString.append(hex);
            }
            return hexString.toString().toUpperCase();
        } catch (Exception e) {
            return "VNPT-SIG-" + UUID.randomUUID().toString().replace("-", "").toUpperCase();
        }
    }
}
