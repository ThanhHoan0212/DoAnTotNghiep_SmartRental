package com.phongtro.backend.controller;
import com.phongtro.backend.config.*;
import com.phongtro.backend.security.*;
import com.phongtro.backend.service.SmartCaService;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.WebMvcTest;
import org.springframework.boot.test.mock.mockito.MockBean;
import org.springframework.context.annotation.Import;
import org.springframework.http.MediaType;
import org.springframework.security.test.context.support.WithMockUser;
import org.springframework.test.web.servlet.MockMvc;
import java.util.*;
import static org.mockito.Mockito.*;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

@WebMvcTest(SmartCaController.class)
@Import({SecurityConfig.class,CorsConfig.class,JwtAuthenticationFilter.class,JwtAuthenticationEntryPoint.class,CustomAccessDeniedHandler.class})
class SmartCaControllerTest {
    @Autowired MockMvc mvc;
    @MockBean SmartCaService signing;
    @MockBean JwtTokenProvider tokens;
    @MockBean UserDetailsServiceImpl details;
    UUID id=UUID.randomUUID();
    @Test void signatureMetadataAndPdfRequireLogin() throws Exception {
        mvc.perform(get("/api/v1/contracts/"+id+"/smartca/document")).andExpect(status().isUnauthorized());
        mvc.perform(get("/api/v1/contracts/"+id+"/smartca/document?readingCopy=true")).andExpect(status().isUnauthorized());
        mvc.perform(get("/api/v1/contracts/"+id+"/smartca/current")).andExpect(status().isUnauthorized());
        verifyNoInteractions(signing);
    }
    @Test @WithMockUser(username="party") void backendReturnsOriginalPdfBytesWithoutCache() throws Exception {
        byte[] pdf="%PDF-test".getBytes(); when(signing.document(id,"party")).thenReturn(pdf);
        mvc.perform(get("/api/v1/contracts/"+id+"/smartca/document")).andExpect(status().isOk())
                .andExpect(content().contentType(MediaType.APPLICATION_PDF)).andExpect(content().bytes(pdf))
                .andExpect(header().string("Cache-Control","no-store"));
    }
    @Test @WithMockUser(username="party") void readingCopyHasSeparateNameAndRequiresExplicitSelection() throws Exception {
        byte[] copy="%PDF-copy".getBytes(); when(signing.readingCopy(id,"party")).thenReturn(copy);
        mvc.perform(get("/api/v1/contracts/"+id+"/smartca/document?readingCopy=true"))
                .andExpect(status().isOk()).andExpect(content().bytes(copy))
                .andExpect(header().string("Cache-Control","no-store"))
                .andExpect(header().string("Content-Disposition","attachment; filename=contract-"+id+"-reading-copy.pdf"));
        verify(signing, never()).document(any(),any());
    }
    @Test @WithMockUser(username="party") void noPendingRequestIsAValidEmptyResult() throws Exception {
        mvc.perform(get("/api/v1/contracts/"+id+"/smartca/current")).andExpect(status().isOk()).andExpect(jsonPath("$.success").value(true));
        verify(signing).currentSigning(id,"party");
    }
    @Test @WithMockUser(username="party") void confirmRequiresExplicitTransaction() throws Exception {
        mvc.perform(post("/api/v1/contracts/"+id+"/smartca/confirm").contentType(MediaType.APPLICATION_JSON).content("{\"sandboxConfirm\":true}"))
                .andExpect(status().isBadRequest()); verifyNoInteractions(signing);
    }
}
