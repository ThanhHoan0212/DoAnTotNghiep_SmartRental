package com.phongtro.backend.service.impl;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.phongtro.backend.entity.OtpPurpose;
import com.phongtro.backend.exception.AppException;
import jakarta.mail.Session;
import jakarta.mail.internet.MimeMessage;
import org.junit.jupiter.api.Test;
import org.springframework.http.HttpMethod;
import org.springframework.http.HttpStatus;
import org.springframework.mail.javamail.JavaMailSender;
import org.springframework.mail.javamail.JavaMailSenderImpl;
import org.springframework.test.util.ReflectionTestUtils;
import org.springframework.test.web.client.MockRestServiceServer;
import org.springframework.web.client.RestClient;

import java.util.Properties;
import java.util.Base64;
import java.io.ByteArrayInputStream;

import static org.hamcrest.Matchers.containsString;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.Mockito.RETURNS_SELF;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;
import static org.springframework.test.web.client.match.MockRestRequestMatchers.header;
import static org.springframework.test.web.client.match.MockRestRequestMatchers.content;
import static org.springframework.test.web.client.match.MockRestRequestMatchers.jsonPath;
import static org.springframework.test.web.client.match.MockRestRequestMatchers.method;
import static org.springframework.test.web.client.match.MockRestRequestMatchers.requestTo;
import static org.springframework.test.web.client.response.MockRestResponseCreators.withStatus;
import static org.springframework.test.web.client.response.MockRestResponseCreators.withSuccess;
import org.springframework.http.MediaType;
import org.springframework.mock.http.client.MockClientHttpRequest;

class SmtpEmailServiceImplTest {
    private final RestClient.Builder httpBuilder = RestClient.builder().baseUrl("https://api.brevo.com");
    private final MockRestServiceServer server = MockRestServiceServer.bindTo(httpBuilder).build();
    private final RestClient.Builder serviceBuilder = mock(RestClient.Builder.class, RETURNS_SELF);

    @Test
    void brevoDeliversOtpByHttpsWithoutSmtpCredentials() {
        var service = brevoService("test-key");
        server.expect(requestTo("https://api.brevo.com/v3/smtp/email"))
                .andExpect(method(HttpMethod.POST))
                .andExpect(header("api-key", "test-key"))
                .andExpect(jsonPath("$.sender.email").value("sender@example.test"))
                .andExpect(jsonPath("$.to[0].email").value("recipient@example.test"))
                .andExpect(jsonPath("$.subject").value(org.hamcrest.Matchers.not(containsString("123456"))))
                .andExpect(jsonPath("$.htmlContent").value(containsString("123456")))
                .andRespond(withStatus(HttpStatus.CREATED));

        service.sendOtpEmail("recipient@example.test", "123456", OtpPurpose.FORGOT_PASSWORD);
        server.verify();
    }

    @Test
    void brevoRejectionFailsOtpDelivery() {
        var service = brevoService("test-key");
        server.expect(requestTo("https://api.brevo.com/v3/smtp/email"))
                .andRespond(withStatus(HttpStatus.UNAUTHORIZED));

        assertThrows(AppException.class,
                () -> service.sendOtpEmail("recipient@example.test", "123456", OtpPurpose.FORGOT_PASSWORD));
        server.verify();
    }

    @Test
    void localSmtpStillSendsThroughJavaMail() {
        var mailSender = mock(JavaMailSender.class);
        var message = new MimeMessage(Session.getInstance(new Properties()));
        when(mailSender.createMimeMessage()).thenReturn(message);
        var service = new SmtpEmailServiceImpl(mailSender, RestClient.builder(), mock(GmailApiClient.class));
        ReflectionTestUtils.setField(service, "provider", "smtp");
        ReflectionTestUtils.setField(service, "mailUsername", "sender@example.test");
        ReflectionTestUtils.setField(service, "mailPassword", "test-password");

        service.sendOtpEmail("recipient@example.test", "123456", OtpPurpose.FORGOT_PASSWORD);

        verify(mailSender).send(message);
    }

    @Test
    void gmailApiRefreshesAccessTokenAndSendsMimeMessage() {
        when(serviceBuilder.build()).thenReturn(httpBuilder.build());
        var gmail = new GmailApiClient(serviceBuilder, "test-client", "test-secret", "test-refresh", "sender@example.test");
        var service = new SmtpEmailServiceImpl(new JavaMailSenderImpl(), RestClient.builder(), gmail);
        ReflectionTestUtils.setField(service, "provider", "gmail-api");

        server.expect(requestTo("https://oauth2.googleapis.com/token"))
                .andExpect(method(HttpMethod.POST))
                .andExpect(content().string(containsString("refresh_token=test-refresh&grant_type=refresh_token")))
                .andRespond(withSuccess("{\"access_token\":\"test-access\",\"expires_in\":3600}", MediaType.APPLICATION_JSON));
        server.expect(org.springframework.test.web.client.ExpectedCount.twice(),
                        requestTo("https://gmail.googleapis.com/gmail/v1/users/me/messages/send"))
                .andExpect(header("Authorization", "Bearer test-access"))
                .andExpect(request -> {
                    String json = ((MockClientHttpRequest) request).getBodyAsString();
                    String raw = new ObjectMapper().readTree(json).get("raw").asText();
                    try {
                        var message = new MimeMessage(Session.getInstance(new Properties()),
                                new ByteArrayInputStream(Base64.getUrlDecoder().decode(raw)));
                        assertEquals("recipient@example.test", message.getAllRecipients()[0].toString());
                        assertTrue(message.getSubject().contains("SmartRental"));
                    } catch (jakarta.mail.MessagingException ex) {
                        throw new AssertionError("Expected a valid MIME message", ex);
                    }
                })
                .andRespond(withSuccess("{\"id\":\"test-message\"}", MediaType.APPLICATION_JSON));

        service.sendOtpEmail("recipient@example.test", "123456", OtpPurpose.FORGOT_PASSWORD);
        service.sendOtpEmail("recipient@example.test", "654321", OtpPurpose.FORGOT_PASSWORD);
        server.verify();
    }

    private SmtpEmailServiceImpl brevoService(String key) {
        when(serviceBuilder.build()).thenReturn(httpBuilder.build());
        var service = new SmtpEmailServiceImpl(new JavaMailSenderImpl(), serviceBuilder, mock(GmailApiClient.class));
        ReflectionTestUtils.setField(service, "provider", "brevo");
        ReflectionTestUtils.setField(service, "brevoApiKey", key);
        ReflectionTestUtils.setField(service, "brevoSenderEmail", "sender@example.test");
        return service;
    }
}
