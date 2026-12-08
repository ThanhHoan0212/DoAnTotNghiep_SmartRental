package com.phongtro.backend.controller;

import com.phongtro.backend.config.CorsConfig;
import com.phongtro.backend.config.SecurityConfig;
import com.phongtro.backend.dto.request.LoginRequest;
import com.phongtro.backend.dto.response.AuthResponse;
import com.phongtro.backend.exception.AppException;
import com.phongtro.backend.exception.ErrorCode;
import com.phongtro.backend.security.*;
import com.phongtro.backend.service.AuthService;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.WebMvcTest;
import org.springframework.boot.test.mock.mockito.MockBean;
import org.springframework.context.annotation.Import;
import org.springframework.http.MediaType;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.web.servlet.mvc.method.annotation.RequestMappingHandlerMapping;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.*;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

@WebMvcTest(AuthController.class)
@Import({SecurityConfig.class, CorsConfig.class, JwtAuthenticationFilter.class,
        JwtAuthenticationEntryPoint.class, CustomAccessDeniedHandler.class})
class AuthControllerTest {
    @Autowired MockMvc mvc;
    @Autowired RequestMappingHandlerMapping mappings;
    @MockBean AuthService auth;
    @MockBean JwtTokenProvider tokens;
    @MockBean UserDetailsServiceImpl details;

    @Test
    void passwordLoginAcceptsRequestWithoutOtp() throws Exception {
        when(auth.login(any())).thenReturn(AuthResponse.builder()
                .accessToken("access").refreshToken("refresh").tokenType("Bearer").build());
        mvc.perform(post("/api/v1/auth/login").contentType(MediaType.APPLICATION_JSON)
                        .content(""" 
                                {"email":"tenant@example.com","password":"Password@123"}
                                """))
                .andExpect(status().isOk()).andExpect(jsonPath("$.success").value(true))
                .andExpect(jsonPath("$.data.accessToken").value("access"))
                .andExpect(jsonPath("$.data.refreshToken").value("refresh"));
        verify(auth).login(argThat(request -> request.getEmail().equals("tenant@example.com")
                && request.getPassword().equals("Password@123")));
    }

    @Test
    void passwordRemainsRequired() throws Exception {
        mvc.perform(post("/api/v1/auth/login").contentType(MediaType.APPLICATION_JSON)
                        .content("{\"email\":\"tenant@example.com\"}"))
                .andExpect(status().isBadRequest());
        verifyNoInteractions(auth);
    }

    @Test
    void wrongPasswordRemainsUnauthorized() throws Exception {
        when(auth.login(any(LoginRequest.class))).thenThrow(new AppException(ErrorCode.BAD_CREDENTIALS));
        mvc.perform(post("/api/v1/auth/login").contentType(MediaType.APPLICATION_JSON)
                        .content("{\"email\":\"tenant@example.com\",\"password\":\"wrong\"}"))
                .andExpect(status().isUnauthorized()).andExpect(jsonPath("$.success").value(false));
    }

    @Test
    void loginOtpEndpointIsRemovedWhileRegistrationOtpRemains() {
        var paths = mappings.getHandlerMethods().keySet().stream()
                .flatMap(mapping -> mapping.getPatternValues().stream()).toList();
        assertFalse(paths.contains("/api/v1/auth/login/send-otp"));
        assertTrue(paths.contains("/api/v1/auth/register/send-otp"));
        assertTrue(paths.contains("/api/v1/auth/forgot-password"));
    }
}
