package com.phongtro.backend.service;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.phongtro.backend.config.VnptSmartCaProperties;
import com.phongtro.backend.service.client.impl.VnptSmartCaClientImpl;
import org.junit.jupiter.api.Test;
import static org.junit.jupiter.api.Assertions.*;

class SmartCaClientTest {
    @Test void successfulHttpStatusWithoutSignatureEvidenceNeverBecomesSigned() throws Exception {
        var server = com.sun.net.httpserver.HttpServer.create(new java.net.InetSocketAddress("127.0.0.1", 0), 0);
        server.createContext("/", exchange -> {
            byte[] body = "{\"status_code\":200,\"data\":{\"status\":\"SIGNED\"}}".getBytes(java.nio.charset.StandardCharsets.UTF_8);
            exchange.getResponseHeaders().set("Content-Type", "application/json");
            exchange.sendResponseHeaders(200, body.length);
            try (var out = exchange.getResponseBody()) { out.write(body); }
        });
        server.start();
        try {
            var config = new VnptSmartCaProperties(); config.setSandboxMode(false);
            config.setBaseUrl("http://127.0.0.1:" + server.getAddress().getPort());
            var client = new VnptSmartCaClientImpl(config, new ObjectMapper());
            assertTrue(client.initiateSign("audit-id", "Audit", "txn", "doc", "hash", "").success());
            assertFalse(client.confirmSign("audit-id", "Audit", "txn", "", "", false).success());
            assertFalse(client.checkSignStatus("txn", "audit-id", "Audit").isSigned());
        } finally { server.stop(0); }
    }
    @Test void demoCannotBeEnabledInProductionProfile() {
        var environment = new org.springframework.mock.env.MockEnvironment();
        environment.setActiveProfiles("prod");
        var config = new VnptSmartCaProperties(); config.setSandboxMode(true); config.setEnvironment(environment);
        assertFalse(config.isSandboxMode());
    }
    @Test void clientCannotForceDemoWhenServerDisablesIt() {
        var config = new VnptSmartCaProperties(); config.setSandboxMode(false);
        var client = new VnptSmartCaClientImpl(config, new ObjectMapper());
        assertFalse(client.confirmSign("audit-id", "Audit", "never-created", "", "", true).success());
    }
    @Test void demoIsExplicitAndBoundToInitiatedSignerAndTransaction() {
        var config = new VnptSmartCaProperties(); config.setSandboxMode(true);
        var client = new VnptSmartCaClientImpl(config, new ObjectMapper());
        assertFalse(client.confirmSign("id", "Audit", "never-created", "", "", true).success());
        assertTrue(client.initiateSign("id", "Audit", "txn", "doc", "hash", "").isSandbox());
        assertFalse(client.confirmSign("other-id", "Audit", "txn", "", "", true).success());
        assertFalse(client.checkSignStatus("txn", "other-id", "Other").isSigned());
        assertEquals("PENDING_CONFIRMATION", client.checkSignStatus("txn", "id", "Audit").status());
        assertTrue(client.confirmSign("id", "Audit", "txn", "", "", true).success());
        assertTrue(client.checkSignStatus("txn", "id", "Audit").isSigned());
        config.setSandboxMode(false);
        assertFalse(client.checkSignStatus("txn", "id", "Audit").isSigned());
        assertFalse(client.confirmSign("id", "Audit", "txn", "", "", true).success());
    }
}
