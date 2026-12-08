package com.phongtro.backend.service;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.phongtro.backend.config.VnptSmartCaProperties;
import com.phongtro.backend.entity.SmartCaTransaction;
import com.phongtro.backend.exception.AppException;
import com.phongtro.backend.repository.SmartCaTransactionRepository;
import com.phongtro.backend.service.client.impl.VnptSmartCaClientImpl;
import org.junit.jupiter.api.*;
import java.util.*;
import java.time.Instant;
import java.nio.charset.StandardCharsets;
import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.Mockito.*;
import static org.mockito.ArgumentMatchers.*;

class SmartCaClientTest {
    VnptSmartCaProperties config=new VnptSmartCaProperties();
    SmartCaTransactionRepository repo=mock(SmartCaTransactionRepository.class);
    Map<String,SmartCaTransaction> saved=new HashMap<>();
    com.sun.net.httpserver.HttpServer server;
    String reply="{\"status_code\":200,\"data\":{\"tran_code\":\"remote-id\"}}";
    Map<String,String> repliesByPath = new HashMap<>();
    String lastBody="",lastPath="";
    VnptSmartCaClientImpl client() { return new VnptSmartCaClientImpl(config,new ObjectMapper(),repo); }
    @BeforeEach void setup() throws Exception {
        config.setSpId("test-app"); config.setSpPassword("test-secret"); config.setSandboxMode(false);
        when(repo.findById(anyString())).thenAnswer(i->Optional.ofNullable(saved.get(i.getArgument(0))));
        when(repo.save(any())).thenAnswer(i->{ SmartCaTransaction t=i.getArgument(0); saved.put(t.getId(),t); return t; });
        server=com.sun.net.httpserver.HttpServer.create(new java.net.InetSocketAddress("127.0.0.1",0),0);
        server.createContext("/",e->{ lastBody=new String(e.getRequestBody().readAllBytes(),StandardCharsets.UTF_8); lastPath=e.getRequestURI().getPath();
            byte[] body=repliesByPath.getOrDefault(lastPath,reply).getBytes(StandardCharsets.UTF_8); e.getResponseHeaders().set("Content-Type","application/json"); e.sendResponseHeaders(200,body.length); try(var out=e.getResponseBody()){out.write(body);} });
        server.start(); config.setBaseUrl("http://127.0.0.1:"+server.getAddress().getPort());
    }
    @AfterEach void stop() { server.stop(0); }
    SmartCaTransaction transaction(boolean sandbox) {
        var t=new SmartCaTransaction(); t.setId("txn"); t.setSignerIdentityHash(ContractDocument.hash("identity")); t.setDocId("doc");
        t.setStatus(SmartCaTransaction.Status.INITIATING); t.setSandbox(sandbox); t.setCertificateSerial("serial"); t.setExpiresAt(Instant.now().plusSeconds(600)); saved.put(t.getId(),t); return t;
    }
    @Test void successfulHttpWithoutSignatureNeverBecomesSigned() {
        transaction(false); var client=client(); assertTrue(client.initiateSign("identity","Name","txn","doc","hash","serial").success());
        reply="{\"status_code\":200,\"data\":{\"status\":\"SIGNED\"}}";
        assertFalse(client.checkSignStatus("txn","identity","Name").isSigned());
        assertFalse(client.confirmSign("identity","Name","txn","pin","",false).success());
    }
    @Test void exactDocumentIsMatchedInsteadOfFirstArrayEntry() {
        transaction(false); var firstClient=client(); firstClient.initiateSign("identity","Name","txn","doc","hash","serial");
        reply="{\"status_code\":200,\"data\":{\"transaction_id\":\"txn\",\"signatures\":[{\"doc_id\":\"wrong\",\"signature_value\":\"wrong-sig\"},{\"doc_id\":\"doc\",\"signature_value\":\"expected-sig\"}]}}";
        var afterRestart=client(); var result=afterRestart.checkSignStatus("txn","identity","Name");
        assertTrue(result.isSigned()); assertEquals("expected-sig",result.signatureValue()); assertTrue(lastPath.contains("remote-id/status"));
        assertEquals(SmartCaTransaction.Status.PENDING,saved.get("txn").getStatus());
    }
    @Test void wrongDocumentOrWrongTransactionCannotSucceed() {
        var t=transaction(false); t.setProviderTransactionId("remote-id"); t.setStatus(SmartCaTransaction.Status.PENDING);
        reply="{\"status_code\":200,\"data\":{\"signatures\":[{\"doc_id\":\"wrong\",\"signature_value\":\"sig\"}]}}";
        assertFalse(client().checkSignStatus("txn","identity","Name").isSigned());
        reply="{\"status_code\":200,\"data\":{\"transaction_id\":\"wrong\",\"signatures\":[{\"doc_id\":\"doc\",\"signature_value\":\"sig\"}]}}";
        assertThrows(AppException.class,()->client().checkSignStatus("txn","identity","Name"));
    }
    @Test void statusRetriesWithOriginalIdWhenProviderIdIsUnknown() {
        var t = transaction(false);
        t.setProviderTransactionId("remote-id");
        t.setStatus(SmartCaTransaction.Status.PENDING);
        repliesByPath.put("/v1/signatures/sign/remote-id/status", """
                {"status_code":404,"message":"sig_tran_not_exist","data":null}
                """);
        repliesByPath.put("/v1/signatures/sign/txn/status", """
                {"status_code":200,"data":{"transaction_id":"txn","signatures":[{"doc_id":"doc","signature_value":"expected-sig"}]}}
                """);

        var result = client().checkSignStatus("txn", "identity", "Name");

        assertTrue(result.isSigned());
        assertEquals("expected-sig", result.signatureValue());
        assertEquals("/v1/signatures/sign/txn/status", lastPath);
        assertEquals(SmartCaTransaction.Status.PENDING, t.getStatus());
    }

    @Test void statusDoesNotRetryOtherProviderErrors() {
        var t = transaction(false);
        t.setProviderTransactionId("remote-id");
        t.setStatus(SmartCaTransaction.Status.PENDING);
        repliesByPath.put("/v1/signatures/sign/remote-id/status", """
                {"status_code":403,"message":"forbidden"}
                """);

        assertThrows(AppException.class, () -> client().checkSignStatus("txn", "identity", "Name"));
        assertEquals("/v1/signatures/sign/remote-id/status", lastPath);
    }
    @Test void certificateFieldsFollowActualVnptResponseAndNoCertificateIsInvented() {
        reply="{\"status_code\":200,\"data\":{\"user_certificates\":[{\"serial_number\":\"serial\",\"cert_subject\":\"CN=Test\",\"cert_valid_to\":\"2099-01-01T00:00:00Z\",\"cert_status\":\"Đang hoạt động\",\"cert_data\":\"AA==\"}]}}";
        var cert=client().getCertificates("identity").get(0); assertEquals("CN=Test",cert.getSubject()); assertEquals("2099-01-01T00:00:00Z",cert.getValidTo());
        reply="{\"status_code\":200,\"data\":{\"user_certificates\":[]}}"; assertTrue(client().getCertificates("identity").isEmpty());
    }
    @Test void nestedPortalEnvelopeDoesNotHideProviderFailure() {
        reply="{\"success\":true,\"responseBody\":{\"success\":false,\"responseBody\":{\"status_code\":401}}}";
        assertThrows(AppException.class,()->client().getCertificates("identity"));
    }
    @Test void sandboxIsBoundToPersistedTransactionAndServerFlag() {
        config.setSandboxMode(true); transaction(true);
        var client=client(); assertTrue(client.initiateSign("identity","Name","txn","doc","hash",null).isSandbox());
        assertThrows(AppException.class,()->client.checkSignStatus("txn","different","Name"));
        assertTrue(client.confirmSign("identity","Name","txn",null,null,true).success());
        assertTrue(client().checkSignStatus("txn","identity","Name").isSigned());
        config.setSandboxMode(false); assertThrows(AppException.class,()->client().checkSignStatus("txn","identity","Name"));
    }
    @Test void noCredentialsDoesNotUseHardcodedDefaults() {
        config.setSpPassword(""); assertThrows(AppException.class,()->client().getCertificates("identity"));
    }
}
