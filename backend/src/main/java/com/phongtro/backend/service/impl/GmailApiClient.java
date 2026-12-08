package com.phongtro.backend.service.impl;

import com.fasterxml.jackson.annotation.JsonProperty;
import jakarta.mail.internet.MimeMessage;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.MediaType;
import org.springframework.http.client.SimpleClientHttpRequestFactory;
import org.springframework.stereotype.Component;
import org.springframework.util.LinkedMultiValueMap;
import org.springframework.web.client.RestClient;

import java.io.ByteArrayOutputStream;
import java.time.Instant;
import java.util.Base64;
import java.util.Map;

@Component
public final class GmailApiClient {
    private final RestClient http;
    private final String clientId;
    private final String clientSecret;
    private final String refreshToken;
    private final String senderEmail;
    private String accessToken;
    private Instant refreshAfter = Instant.EPOCH;

    public GmailApiClient(RestClient.Builder builder,
                          @Value("${GMAIL_OAUTH_CLIENT_ID:}") String clientId,
                          @Value("${GMAIL_OAUTH_CLIENT_SECRET:}") String clientSecret,
                          @Value("${GMAIL_OAUTH_REFRESH_TOKEN:}") String refreshToken,
                          @Value("${GMAIL_SENDER_EMAIL:}") String senderEmail) {
        var requestFactory = new SimpleClientHttpRequestFactory();
        requestFactory.setConnectTimeout(5_000);
        requestFactory.setReadTimeout(10_000);
        this.http = builder.requestFactory(requestFactory).build();
        this.clientId = clientId.strip();
        this.clientSecret = clientSecret.strip();
        this.refreshToken = refreshToken.strip();
        this.senderEmail = senderEmail.strip();
    }

    boolean isConfigured() {
        return !clientId.isEmpty() && !clientSecret.isEmpty() && !refreshToken.isEmpty() && !senderEmail.isEmpty();
    }

    String senderEmail() {
        return senderEmail;
    }

    void send(MimeMessage message) throws Exception {
        message.saveChanges();
        var messageBytes = new ByteArrayOutputStream();
        message.writeTo(messageBytes);
        String raw = Base64.getUrlEncoder().withoutPadding().encodeToString(messageBytes.toByteArray());
        http.post()
                .uri("https://gmail.googleapis.com/gmail/v1/users/me/messages/send")
                .headers(headers -> headers.setBearerAuth(getAccessToken()))
                .contentType(MediaType.APPLICATION_JSON)
                .body(Map.of("raw", raw))
                .retrieve()
                .toBodilessEntity();
    }

    private synchronized String getAccessToken() {
        Instant now = Instant.now();
        if (now.isBefore(refreshAfter)) {
            return accessToken;
        }

        var form = new LinkedMultiValueMap<String, String>();
        form.add("client_id", clientId);
        form.add("client_secret", clientSecret);
        form.add("refresh_token", refreshToken);
        form.add("grant_type", "refresh_token");
        TokenResponse token = http.post()
                .uri("https://oauth2.googleapis.com/token")
                .contentType(MediaType.APPLICATION_FORM_URLENCODED)
                .body(form)
                .retrieve()
                .body(TokenResponse.class);
        if (token == null || token.accessToken() == null || token.accessToken().isBlank() || token.expiresIn() <= 0) {
            throw new IllegalStateException("Google did not return a usable access token");
        }
        accessToken = token.accessToken();
        refreshAfter = now.plusSeconds(Math.max(0, token.expiresIn() - 60));
        return accessToken;
    }

    private record TokenResponse(@JsonProperty("access_token") String accessToken,
                                 @JsonProperty("expires_in") long expiresIn) {
    }
}
