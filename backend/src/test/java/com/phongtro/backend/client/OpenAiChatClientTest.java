package com.phongtro.backend.client;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.phongtro.backend.dto.ai.ChatbotContextDto;
import com.phongtro.backend.dto.ai.ChatbotRequestDto;
import com.phongtro.backend.dto.ai.ChatbotRoomDto;
import org.junit.jupiter.api.Test;
import org.springframework.http.MediaType;
import org.springframework.test.web.client.MockRestServiceServer;
import org.springframework.web.client.RestClient;

import java.util.List;
import java.util.Map;

import static org.junit.jupiter.api.Assertions.*;
import static org.springframework.test.web.client.match.MockRestRequestMatchers.*;
import static org.springframework.test.web.client.response.MockRestResponseCreators.withSuccess;

class OpenAiChatClientTest {
    @Test void usesResponsesApiAndReturnsOnlyRealPublicRooms() throws Exception {
        var json = new ObjectMapper();
        var builder = RestClient.builder().baseUrl("https://api.openai.com/v1");
        var server = MockRestServiceServer.bindTo(builder).build();
        var client = new OpenAiChatClient(json, builder.build(), "gpt-5-mini", true, 1);
        String answer = json.writeValueAsString(Map.of(
                "reply", "Có một phòng có Wi-Fi.",
                "room_ids", List.of("fabricated", "public-room", "public-room"),
                "follow_up_questions", List.of("Bạn cần chỗ để xe không?")));
        String payload = json.writeValueAsString(Map.of("status", "completed", "output", List.of(
                Map.of("type", "reasoning"),
                Map.of("type", "message", "content", List.of(Map.of("type", "output_text", "text", answer))))));
        server.expect(requestTo("https://api.openai.com/v1/responses"))
                .andExpect(jsonPath("$.store").value(false))
                .andExpect(jsonPath("$.text.format.strict").value(true))
                .andExpect(request -> {
                    var body = ((org.springframework.mock.http.client.MockClientHttpRequest) request).getBodyAsString();
                    assertFalse(body.contains("private-room"));
                    assertFalse(body.contains("private address"));
                    assertFalse(body.contains("account-id"));
                    assertFalse(body.contains("session-id"));
                    assertTrue(body.contains("public-room"));
                })
                .andRespond(withSuccess(payload, MediaType.APPLICATION_JSON));
        var room = ChatbotRoomDto.builder().roomId("public-room").title("Tin đang mở")
                .price(4_000_000d).area(25d).amenities(List.of("Wi-Fi")).build();
        var request = ChatbotRequestDto.builder().sessionId("session-id").userId("account-id")
                .context(ChatbotContextDto.builder().roomId("private-room")
                        .room(ChatbotRoomDto.builder().address("private address").build()).build())
                .candidateRooms(List.of(room)).message("Có phòng Wi-Fi không?").build();

        var response = client.respond(request).orElseThrow();
        assertEquals("Có một phòng có Wi-Fi.", response.getReply());
        assertEquals(List.of(Map.of("room_id", "public-room", "title", "Tin đang mở", "price", 4_000_000d, "district", "")),
                response.getSuggestedRooms());
        assertEquals(2, client.history("session-id").size());
        assertTrue(client.history("other-session").isEmpty());
        assertTrue(client.respond(request).isEmpty());
        server.verify();
    }
}
