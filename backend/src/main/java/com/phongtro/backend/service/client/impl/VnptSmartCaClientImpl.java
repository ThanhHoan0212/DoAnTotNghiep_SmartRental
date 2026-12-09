package com.phongtro.backend.service.client.impl;

import com.fasterxml.jackson.databind.*;
import com.phongtro.backend.config.VnptSmartCaProperties;
import com.phongtro.backend.dto.smartca.SmartCaCertificateInfo;
import com.phongtro.backend.entity.SmartCaTransaction;
import com.phongtro.backend.exception.*;
import com.phongtro.backend.repository.SmartCaTransactionRepository;
import com.phongtro.backend.service.*;
import com.phongtro.backend.service.client.VnptSmartCaClient;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Component;
import java.net.*;
import java.net.http.*;
import java.nio.charset.StandardCharsets;
import java.time.*;
import java.util.*;

@Component @RequiredArgsConstructor
public class VnptSmartCaClientImpl implements VnptSmartCaClient {
    private final VnptSmartCaProperties config;
    private final ObjectMapper json;
    private final SmartCaTransactionRepository transactions;
    private static final HttpClient HTTP = HttpClient.newBuilder().connectTimeout(Duration.ofSeconds(8)).followRedirects(HttpClient.Redirect.NEVER).build();

    @Override public String getAccessToken() {
        if (!config.hasCredentials()) throw unavailable("Máy chủ chưa cấu hình tài khoản tích hợp SmartCA.");
        String body = "client_id=" + encode(config.getClientId()) + "&client_secret=" + encode(config.getClientSecret()) + "&grant_type=client_credentials";
        JsonNode result = send(config.getAuthUrl(), body, "application/x-www-form-urlencoded", null);
        String token = result.path("access_token").asText();
        if (token.isBlank()) throw unavailable("SmartCA chưa cấp mã truy cập cho tài khoản tích hợp.");
        return token;
    }
    @Override public List<SmartCaCertificateInfo> getCertificates(String userId) {
        if (config.isSandboxMode()) return List.of(); // No fabricated certificate masquerading as a CA-issued certificate.
        requireCredentials();
        JsonNode result = post("/v1/credentials/get_certificate", Map.of("sp_id", config.getSpId(), "sp_password", config.getSpPassword(),
                "user_id", userId, "serial_number", "", "transaction_id", "SR_CERT_"+UUID.randomUUID()));
        requireSuccess(result);
        JsonNode list = result.path("data").path("user_certificates");
        if (!list.isArray()) throw unavailable("Phản hồi danh sách chứng thư SmartCA không hợp lệ.");
        List<SmartCaCertificateInfo> output = new ArrayList<>();
        for (JsonNode cert : list) {
            String chain = SigningCertificateValidator.pem(cert.path("chain_data").path("ca_cert").asText(""))
                    + SigningCertificateValidator.pem(cert.path("chain_data").path("root_cert").asText(""));
            output.add(SmartCaCertificateInfo.builder().serialNumber(cert.path("serial_number").asText())
                    .subject(value(cert,"cert_subject","subject")).issuer(cert.path("issuer").asText("VNPT-CA"))
                    .validFrom(value(cert,"cert_valid_from","valid_from")).validTo(value(cert,"cert_valid_to","valid_to"))
                    .status(value(cert,"cert_status","status")).certificatePem(SigningCertificateValidator.pem(cert.path("cert_data").asText("")))
                    .chainPem(chain).build());
        }
        return output;
    }
    @Override public SmartCaSignInitResult initiateSign(String userId, String userName, String transactionId, String docId, String hash, String serial) {
        SmartCaTransaction txn = bound(transactionId, userId);
        if (!txn.pending()) return new SmartCaSignInitResult(false,transactionId,txn.getStatus().name(),"Giao dịch đã kết thúc.",txn.isSandbox());
        if (txn.isSandbox()) {
            if (!config.isSandboxMode()) throw unavailable("Máy chủ đã tắt chế độ mô phỏng.");
            txn.setStatus(SmartCaTransaction.Status.PENDING); transactions.save(txn);
            return new SmartCaSignInitResult(true, transactionId,"PENDING_CONFIRMATION","Chế độ mô phỏng, không tạo chữ ký số thật.",true);
        }
        requireCredentials();
        if (serial == null || serial.isBlank()) throw unavailable("Chưa chọn chứng thư số để gửi yêu cầu ký.");
        try {
            JsonNode result = post("/v1/signatures/sign", Map.of("sp_id",config.getSpId(),"sp_password",config.getSpPassword(),"user_id",userId,
                    "serial_number",serial,"transaction_id",transactionId,"transaction_desc","Ký hợp đồng " + docId,
                    "sign_files",List.of(Map.of("doc_id",docId,"file_type","pdf","sign_type","hash","data_to_be_signed",hash))));
            requireSuccess(result);
            String providerId = value(result.path("data"),"tran_code","transaction_id");
            if (providerId.isBlank()) throw unavailable("SmartCA chưa trả mã giao dịch. Vui lòng kiểm tra lại trạng thái trước khi tạo yêu cầu mới.");
            txn.setProviderTransactionId(providerId); txn.setStatus(SmartCaTransaction.Status.PENDING); transactions.save(txn);
            return new SmartCaSignInitResult(true,transactionId,"PENDING_CONFIRMATION","Mở ứng dụng SmartCA để kiểm tra và xác nhận yêu cầu ký.",false);
        } catch (AppException ex) {
            txn.setStatus(SmartCaTransaction.Status.FAILED); txn.setMessage(ex.getMessage()); transactions.save(txn);
            return new SmartCaSignInitResult(false,transactionId,"FAILED",ex.getMessage(),false);
        }
    }
    @Override public SmartCaConfirmResult confirmSign(String userId, String name, String transactionId, String pin, String sad, boolean forceSandbox) {
        SmartCaTransaction txn = bound(transactionId,userId);
        if (!txn.isSandbox() || !config.isSandboxMode() || !forceSandbox || !txn.pending())
            return new SmartCaConfirmResult(false,transactionId,"FAILED","Yêu cầu ký thật cần xác nhận trên ứng dụng SmartCA.",null,null,null);
        txn.setSignatureValue("SIMULATED-"+transactionId); txn.setCertificateSerial("SIMULATED");
        txn.setStatus(SmartCaTransaction.Status.SIGNED); txn.setSignedAt(Instant.now()); transactions.save(txn);
        return new SmartCaConfirmResult(true,transactionId,"SIGNED","Đã xác nhận mô phỏng.",txn.getSignatureValue(),"SIMULATED",null);
    }
    @Override public SmartCaStatusResult checkSignStatus(String transactionId, String userId, String name) {
        SmartCaTransaction txn = bound(transactionId,userId);
        if (txn.isSandbox()) {
            if (!config.isSandboxMode()) throw unavailable("Máy chủ đã tắt chế độ mô phỏng.");
            return status(txn, txn.getStatus()==SmartCaTransaction.Status.SIGNED);
        }
        if (!txn.pending()) return status(txn, txn.getStatus()==SmartCaTransaction.Status.SIGNED);
        String providerId = txn.getProviderTransactionId();
        if (providerId == null || providerId.isBlank()) throw unavailable("Thiếu mã giao dịch từ VNPT. Vui lòng tạo lại yêu cầu ký.");
        var body = Map.of("sp_id",config.getSpId(),"sp_password",config.getSpPassword(),"user_id",userId,"transaction_id",transactionId);
        String statusPath = "/v1/signatures/sign/";
        JsonNode result = post(statusPath + encode(providerId) + "/status", body);
        if (!providerId.equals(transactionId) && result.path("status_code").asInt() == 404
                && "sig_tran_not_exist".equals(result.path("message").asText())) {
            // The UAT gateway can index status by the transaction ID supplied when submitting the request.
            result = post(statusPath + encode(transactionId) + "/status", body);
        }
        String providerStatus = value(result.path("data"),"status","transaction_status").toUpperCase(Locale.ROOT);
        if (Set.of("REJECTED","CANCELLED","EXPIRED","FAILED").contains(providerStatus)) {
            txn.setStatus(SmartCaTransaction.Status.valueOf(providerStatus)); txn.setMessage("Yêu cầu ký đã bị từ chối, hủy hoặc hết hạn."); transactions.save(txn); return status(txn,false);
        }
        requireSuccess(result);
        JsonNode returned = result.path("data").path("transaction_id");
        if (returned.isTextual() && !returned.asText().isBlank() && !transactionId.equals(returned.asText()) && !providerId.equals(returned.asText()))
            throw unavailable("Kết quả SmartCA không khớp mã giao dịch.");
        JsonNode signatures = result.path("data").path("signatures");
        String signature = null; int matches=0;
        if (signatures.isArray()) for (var item : signatures) if (txn.getDocId().equals(item.path("doc_id").asText())) {
            matches++; signature = item.path("signature_value").asText("");
        }
        if (matches > 1) throw unavailable("SmartCA trả nhiều kết quả cho cùng tài liệu.");
        if (signature != null && !signature.isBlank()) {
            // Only the service may mark SIGNED, after cryptographic/PDF/certificate validation.
            return new SmartCaStatusResult(true,transactionId,"SIGNED","Đã nhận chữ ký; đang xác minh.",signature,txn.getCertificateSerial(),txn.getCertificateSubject(),true);
        }
        return status(txn,false);
    }
    private SmartCaStatusResult status(SmartCaTransaction t, boolean signed) {
        return new SmartCaStatusResult(true,t.getId(),signed?"SIGNED":t.pending()?"PENDING_CONFIRMATION":t.getStatus().name(),
                t.getMessage()==null?"Đang chờ xác nhận trên SmartCA.":t.getMessage(),signed?t.getSignatureValue():null,t.getCertificateSerial(),t.getCertificateSubject(),signed);
    }
    private SmartCaTransaction bound(String id,String identity) {
        SmartCaTransaction t=transactions.findById(id).orElseThrow(()->unavailable("Không tìm thấy giao dịch ký. Vui lòng mở lại bước ký."));
        if (!Objects.equals(t.getSignerIdentityHash(),ContractDocument.hash(identity))) throw new AppException(ErrorCode.UNAUTHORIZED);
        return t;
    }
    private JsonNode post(String path, Object body) {
        requireCredentials();
        if (!config.hasValidHostedUatConfiguration())
            throw unavailable("Máy chủ chưa cấu hình đúng gateway và chứng thư CA cho SmartCA Demo.");
        try { return send(config.getBaseUrl().replaceAll("/+$","")+path,json.writeValueAsString(body),"application/json",null); }
        catch (com.fasterxml.jackson.core.JsonProcessingException ex) { throw unavailable("Không chuẩn bị được yêu cầu SmartCA."); }
    }
    private JsonNode send(String url, String body, String contentType, String token) {
        try {
            URI uri=URI.create(url);
            boolean local = config.isLocalEnvironment() && Set.of("127.0.0.1","localhost","[::1]").contains(uri.getHost());
            if (!"https".equals(uri.getScheme()) && !local) throw unavailable("SmartCA yêu cầu kết nối HTTPS hợp lệ.");
            var request=HttpRequest.newBuilder(uri).timeout(Duration.ofSeconds(12)).header("Content-Type",contentType).header("Accept","application/json");
            if (token!=null) request.header("Authorization","Bearer "+token);
            var response=HTTP.send(request.POST(HttpRequest.BodyPublishers.ofString(body)).build(),HttpResponse.BodyHandlers.ofString());
            JsonNode result;
            try { result=json.readTree(response.body()); } catch (Exception ex) { throw unavailable("SmartCA trả phản hồi không hợp lệ."); }
            for (int i=0;i<4 && result.has("responseBody");i++) result=result.path("responseBody");
            if (response.statusCode()<200 || response.statusCode()>=300) {
                if (response.statusCode()==401 || response.statusCode()==403) throw unavailable("SmartCA từ chối thông tin tích hợp hoặc quyền truy cập chứng thư.");
                throw unavailable("SmartCA chưa xử lý được yêu cầu (HTTP "+response.statusCode()+"). Vui lòng thử lại sau.");
            }
            return result;
        } catch (AppException ex) { throw ex; }
        catch (InterruptedException ex) { Thread.currentThread().interrupt(); throw unavailable("Kết nối SmartCA bị gián đoạn."); }
        catch (Exception ex) {
            for (Throwable cause=ex;cause!=null;cause=cause.getCause()) if (cause instanceof javax.net.ssl.SSLException)
                throw unavailable("Không xác minh được chứng chỉ HTTPS của SmartCA. Vui lòng liên hệ VNPT kiểm tra môi trường tích hợp.");
            throw unavailable("Chưa kết nối được SmartCA hoặc máy chủ phản hồi quá lâu. Vui lòng thử lại.");
        }
    }
    private void requireSuccess(JsonNode result) {
        if (result.path("status_code").asInt(-1)!=200 || result.has("success") && !result.path("success").asBoolean())
            throw unavailable("SmartCA chưa chấp nhận yêu cầu. Kiểm tra quyền tích hợp và chứng thư số của tài khoản.");
    }
    private void requireCredentials() { if (!config.hasSpCredentials()) throw unavailable("Máy chủ chưa cấu hình sp_id/sp_password cho SmartCA."); }
    private static String value(JsonNode node,String primary,String fallback) { return node.path(primary).asText(node.path(fallback).asText("")); }
    private static String encode(String s) { return URLEncoder.encode(s,StandardCharsets.UTF_8); }
    private static AppException unavailable(String message) { return new AppException(ErrorCode.SMARTCA_UNAVAILABLE,message); }
    @Override public boolean registerCertificate(String uid,String fullName,String phone,String email) {
        try {
            JsonNode result=send(config.getPartnerInitUrl(),json.writeValueAsString(Map.of("uid",uid,"fullName",fullName,"phone",phone,"email",email,"loaiGiayTo","cccd","pricingCode","19187")),"application/json",getAccessToken());
            return result.path("success").asBoolean(false) || result.path("status_code").asInt(-1)==200;
        } catch (Exception ex) { return false; }
    }
}
