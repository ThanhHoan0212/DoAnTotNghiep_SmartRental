package com.phongtro.backend.controller;
import com.phongtro.backend.config.*;
import com.phongtro.backend.security.*;
import com.phongtro.backend.service.ImageUploadService;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.WebMvcTest;
import org.springframework.boot.test.mock.mockito.MockBean;
import org.springframework.context.annotation.Import;
import org.springframework.mock.web.MockMultipartFile;
import org.springframework.security.test.context.support.WithMockUser;
import org.springframework.test.web.servlet.MockMvc;
import java.util.UUID;
import static org.mockito.Mockito.*;
import static org.mockito.ArgumentMatchers.*;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

@WebMvcTest(ImageUploadController.class)
@Import({SecurityConfig.class, CorsConfig.class, JwtAuthenticationFilter.class,
        JwtAuthenticationEntryPoint.class, CustomAccessDeniedHandler.class})
class ImageUploadControllerTest {
    @Autowired MockMvc mvc;
    @MockBean ImageUploadService images;
    @MockBean JwtTokenProvider tokens;
    @MockBean UserDetailsServiceImpl details;
    MockMultipartFile file() { return new MockMultipartFile("file", "room.png", "image/png", new byte[]{1}); }
    @Test void uploadRequiresAuthentication() throws Exception {
        mvc.perform(multipart("/api/v1/media/images").file(file()).param("purpose", "ROOM"))
                .andExpect(status().isUnauthorized()); verifyNoInteractions(images);
    }
    @Test @WithMockUser(username = "owner") void uploadPassesIdentityAndReturnsUrl() throws Exception {
        when(images.upload(any(), any(), isNull(), eq("owner"))).thenReturn(new ImageUploadService.ImageResponse(UUID.randomUUID(), "https://res.cloudinary.com/test/room.png"));
        mvc.perform(multipart("/api/v1/media/images").file(file()).param("purpose", "ROOM"))
                .andExpect(status().isOk()).andExpect(jsonPath("$.data.url").value("https://res.cloudinary.com/test/room.png"));
    }
    @Test @WithMockUser void missingFileOrInvalidPurposeIsBadRequest() throws Exception {
        mvc.perform(multipart("/api/v1/media/images").param("purpose", "ROOM")).andExpect(status().isBadRequest());
        mvc.perform(multipart("/api/v1/media/images").file(file()).param("purpose", "OTHER")).andExpect(status().isBadRequest());
        verifyNoInteractions(images);
    }
    @Test void privateImageCannotBeReadAnonymously() throws Exception {
        mvc.perform(get("/api/v1/media/images/" + UUID.randomUUID() + "/content")).andExpect(status().isUnauthorized());
        verifyNoInteractions(images);
    }
}
