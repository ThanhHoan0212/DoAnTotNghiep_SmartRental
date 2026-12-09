package com.phongtro.backend.client;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.phongtro.backend.config.VnptEkycProperties;
import com.phongtro.backend.exception.AppException;
import com.phongtro.backend.exception.ErrorCode;
import com.phongtro.backend.service.client.impl.VnptEkycClientImpl;
import com.sun.net.httpserver.HttpServer;
import org.junit.jupiter.api.Test;
import org.springframework.mock.web.MockMultipartFile;

import java.net.InetSocketAddress;
import java.nio.charset.StandardCharsets;
import java.util.Base64;
import java.util.concurrent.atomic.AtomicReference;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertThrows;

class VnptEkycAuthorizationTest {
    private final VnptEkycProperties properties = new VnptEkycProperties();
    private final VnptEkycClientImpl client = new VnptEkycClientImpl(properties, new ObjectMapper());
    private final MockMultipartFile image = new MockMultipartFile("image", "sample.png", "image/png", new byte[]{1});

    @Test
    void missingAccessTokenStopsBeforeUploadEvenWithTokenKey() {
        properties.setTokenKey("test-key");
        assertProviderUnavailable();
    }

    @Test
    void expiredAccessTokenStopsBeforeUpload() {
        String claims = Base64.getUrlEncoder().withoutPadding()
                .encodeToString("{\"exp\":1}".getBytes(StandardCharsets.UTF_8));
        properties.setAccessToken("Bearer test." + claims + ".test");
        assertProviderUnavailable();
    }

    @Test
    void uploadUnauthorizedReportsProviderUnavailable() throws Exception {
        var authorization = new AtomicReference<String>();
        HttpServer endpoint = HttpServer.create(new InetSocketAddress("127.0.0.1", 0), 0);
        endpoint.createContext("/file", request -> {
            try (request) {
                authorization.set(request.getRequestHeaders().getFirst("Authorization"));
                request.getRequestBody().transferTo(java.io.OutputStream.nullOutputStream());
                byte[] response = "{\"error\":\"invalid_token\"}".getBytes(StandardCharsets.UTF_8);
                request.sendResponseHeaders(401, response.length);
                request.getResponseBody().write(response);
            }
        });
        endpoint.start();
        try {
            properties.setAddFileUrl("http://127.0.0.1:" + endpoint.getAddress().getPort() + "/file");
            properties.setAccessToken("  bearer   test-access  ");
            assertProviderUnavailable();
            assertEquals("Bearer test-access", authorization.get());
        } finally {
            endpoint.stop(0);
        }
    }

    private void assertProviderUnavailable() {
        AppException error = assertThrows(AppException.class, () -> client.extractIdCard(image, null, null));
        assertEquals(ErrorCode.EKYC_PROVIDER_UNAVAILABLE, error.getErrorCode());
    }
}
