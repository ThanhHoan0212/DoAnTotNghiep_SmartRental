package com.phongtro.backend.service.impl;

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

import static org.hamcrest.Matchers.containsString;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.mockito.Mockito.RETURNS_SELF;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;
import static org.springframework.test.web.client.match.MockRestRequestMatchers.header;
import static org.springframework.test.web.client.match.MockRestRequestMatchers.jsonPath;
import static org.springframework.test.web.client.match.MockRestRequestMatchers.method;
import static org.springframework.test.web.client.match.MockRestRequestMatchers.requestTo;
import static org.springframework.test.web.client.response.MockRestResponseCreators.withStatus;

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
        var service = new SmtpEmailServiceImpl(mailSender, RestClient.builder());
        ReflectionTestUtils.setField(service, "provider", "smtp");
        ReflectionTestUtils.setField(service, "mailUsername", "sender@example.test");
        ReflectionTestUtils.setField(service, "mailPassword", "test-password");

        service.sendOtpEmail("recipient@example.test", "123456", OtpPurpose.FORGOT_PASSWORD);

        verify(mailSender).send(message);
    }

    private SmtpEmailServiceImpl brevoService(String key) {
        when(serviceBuilder.build()).thenReturn(httpBuilder.build());
        var service = new SmtpEmailServiceImpl(new JavaMailSenderImpl(), serviceBuilder);
        ReflectionTestUtils.setField(service, "provider", "brevo");
        ReflectionTestUtils.setField(service, "brevoApiKey", key);
        ReflectionTestUtils.setField(service, "brevoSenderEmail", "sender@example.test");
        return service;
    }
}
