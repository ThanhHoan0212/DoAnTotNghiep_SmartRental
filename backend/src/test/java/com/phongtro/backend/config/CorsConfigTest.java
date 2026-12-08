package com.phongtro.backend.config;
import org.junit.jupiter.api.Test;
import org.springframework.mock.env.MockEnvironment;
import org.springframework.mock.web.MockHttpServletRequest;
import org.springframework.test.util.ReflectionTestUtils;
import static org.junit.jupiter.api.Assertions.*;

class CorsConfigTest {
    CorsConfig config(String profile) {
        var env = new MockEnvironment(); env.setActiveProfiles(profile);
        var config = new CorsConfig(env);
        ReflectionTestUtils.setField(config, "allowedOrigins", "https://smartrental.example.com");
        return config;
    }
    @Test void developmentAllowsExpoWebOnPrivateLan() {
        var cors = config("dev").corsConfigurationSource().getCorsConfiguration(new MockHttpServletRequest("OPTIONS", "/api/v1/rooms"));
        assertNotNull(cors);
        assertEquals("http://192.168.1.13:8081", cors.checkOrigin("http://192.168.1.13:8081"));
        assertEquals("http://172.29.160.1:8081", cors.checkOrigin("http://172.29.160.1:8081"));
        assertNull(cors.checkOrigin("https://untrusted.example.com"));
    }
    @Test void productionOnlyAllowsConfiguredOrigins() {
        var cors = config("prod").corsConfigurationSource().getCorsConfiguration(new MockHttpServletRequest("OPTIONS", "/api/v1/rooms"));
        assertNotNull(cors);
        assertNull(cors.checkOrigin("http://192.168.1.13:8081"));
        assertEquals("https://smartrental.example.com", cors.checkOrigin("https://smartrental.example.com"));
    }
}
