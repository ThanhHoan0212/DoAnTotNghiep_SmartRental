package com.phongtro.backend.controller;

import com.phongtro.backend.config.CorsConfig;
import com.phongtro.backend.config.SecurityConfig;
import com.phongtro.backend.entity.Role;
import com.phongtro.backend.entity.User;
import com.phongtro.backend.entity.UserStatus;
import com.phongtro.backend.security.*;
import com.phongtro.backend.service.NotificationService;
import com.phongtro.backend.service.NotificationStream;
import jakarta.servlet.AsyncEvent;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.WebMvcTest;
import org.springframework.boot.test.mock.mockito.MockBean;
import org.springframework.context.ApplicationEventPublisher;
import org.springframework.context.annotation.Import;
import org.springframework.jdbc.datasource.DataSourceTransactionManager;
import org.springframework.mock.web.MockAsyncContext;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.MvcResult;
import org.springframework.transaction.event.TransactionalEventListenerFactory;
import org.springframework.transaction.support.TransactionTemplate;

import javax.sql.DataSource;
import java.sql.Connection;
import java.util.UUID;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.asyncDispatch;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

@WebMvcTest(NotificationController.class)
@Import({SecurityConfig.class, CorsConfig.class, JwtAuthenticationFilter.class, JwtAuthenticationEntryPoint.class,
        CustomAccessDeniedHandler.class, NotificationStream.class, TransactionalEventListenerFactory.class})
class NotificationStreamTest {
    @Autowired MockMvc mvc;
    @Autowired ApplicationEventPublisher events;
    @MockBean NotificationService notifications;
    @MockBean JwtTokenProvider tokens;
    @MockBean UserDetailsServiceImpl details;

    private static final String URL = "/api/v1/notifications/stream";

    @Test
    void requiresAuthentication() throws Exception {
        mvc.perform(get(URL)).andExpect(status().isUnauthorized());
    }

    private MvcResult connect(UUID id) throws Exception {
        String token = id.toString();
        String email = token + "@example.test";
        when(tokens.validateToken(token)).thenReturn(true);
        when(tokens.getEmailFromToken(token)).thenReturn(email);
        when(details.loadUserByUsername(email)).thenReturn(UserPrincipal.create(User.builder()
                .id(id).email(email).role(Role.TENANT).status(UserStatus.ACTIVE).build()));
        return mvc.perform(get(URL).header("Authorization", "Bearer " + token))
                .andExpect(request().asyncStarted())
                .andExpect(content().contentTypeCompatibleWith("text/event-stream"))
                .andExpect(content().string("data:ready\n\n"))
                .andReturn();
    }

    @Test
    void authenticatedStreamCanFinishWithoutASecondLogin() throws Exception {
        var connection = connect(UUID.randomUUID());
        var async = (MockAsyncContext) connection.getRequest().getAsyncContext();
        for (var listener : async.getListeners()) {
            listener.onTimeout(new AsyncEvent(async));
        }
        mvc.perform(asyncDispatch(connection)).andExpect(status().isOk());
    }

    @Test
    void onlyCommittedChangesReachEverySessionOfTheRecipient() throws Exception {
        UUID recipient = UUID.randomUUID();
        var web = connect(recipient);
        var phone = connect(recipient);
        var other = connect(UUID.randomUUID());
        var source = mock(DataSource.class);
        when(source.getConnection()).thenReturn(mock(Connection.class));
        var tx = new TransactionTemplate(new DataSourceTransactionManager(source));
        var changed = new NotificationStream.Changed(recipient);
        tx.executeWithoutResult(status -> {
            events.publishEvent(changed);
            status.setRollbackOnly();
        });
        tx.executeWithoutResult(status -> {
            events.publishEvent(changed);
            assertEquals("data:ready\n\n".length(), web.getResponse().getContentAsByteArray().length);
        });
        String expected = "data:ready\n\ndata:changed\n\n";
        assertEquals(expected, web.getResponse().getContentAsString());
        assertEquals(expected, phone.getResponse().getContentAsString());
        assertEquals("data:ready\n\n", other.getResponse().getContentAsString());
    }
}
