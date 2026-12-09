package com.phongtro.backend.service;

import com.phongtro.backend.client.AiServiceClient;
import com.phongtro.backend.dto.ai.*;
import com.phongtro.backend.entity.*;
import com.phongtro.backend.exception.AppException;
import com.phongtro.backend.repository.*;
import org.junit.jupiter.api.Test;
import org.mockito.ArgumentCaptor;
import java.util.*;
import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.Mockito.*;
import static org.mockito.ArgumentMatchers.*;

class RentalChatbotServiceTest {
    final AiServiceClient ai = mock(AiServiceClient.class);
    final RoomRepository rooms = mock(RoomRepository.class);
    final UserRepository users = mock(UserRepository.class);
    final com.phongtro.backend.client.OpenAiChatClient openAi = mock(com.phongtro.backend.client.OpenAiChatClient.class);
    final RentalChatbotService service = new RentalChatbotService(ai, rooms, users, openAi);
    Room room(RoomStatus status) {
        return Room.builder().id(UUID.randomUUID()).landlord(User.builder().id(UUID.randomUUID()).build()).status(status)
                .title("Actual title").district("Quận 7").address("Actual address").price(4200000.).area(25.).build();
    }
    ChatbotRequestDto input(String id) {
        return ChatbotRequestDto.builder().sessionId("browser-session").message("Giá điện phòng này?").userId("forged-user")
                .context(ChatbotContextDto.builder().roomId(id).room(ChatbotRoomDto.builder().title("forged").price(1.).build()).build())
                .candidateRooms(List.of(ChatbotRoomDto.builder().title("forged candidate").build())).build();
    }
    void response() {
        when(ai.sendChatMessage(any())).thenReturn(Optional.of(ChatbotResponseDto.builder().reply("reply").intent("ask_electricity").build()));
    }
    @Test void sendsUnmodifiedUuidAndTrustedDatabaseFactsInsteadOfCallerSnapshot() {
        Room target=room(RoomStatus.APPROVED), rented=room(RoomStatus.RENTED);
        when(rooms.findById(target.getId())).thenReturn(Optional.of(target));
        when(rooms.findAvailableRecommendationRooms()).thenReturn(List.of(target,rented));
        response();
        service.respond(input(target.getId().toString()),null);
        var request=ArgumentCaptor.forClass(ChatbotRequestDto.class);verify(ai).sendChatMessage(request.capture());
        var sent=request.getValue();
        assertEquals(target.getId().toString(),sent.getContext().getRoomId());
        assertEquals("Actual title",sent.getContext().getRoom().getTitle());
        assertEquals(4200000.,sent.getContext().getRoom().getPrice());
        assertTrue(sent.getContext().getRoom().getAddress().contains("Actual address"));
        assertEquals(1,sent.getCandidateRooms().size());
        assertNull(sent.getUserId());
    }
    @Test void guestCannotReadPendingRoomThroughChatContext() {
        Room hidden=room(RoomStatus.PENDING);
        when(rooms.findById(hidden.getId())).thenReturn(Optional.of(hidden));
        when(rooms.findAvailableRecommendationRooms()).thenReturn(List.of());response();
        service.respond(input(hidden.getId().toString()),null);
        var request=ArgumentCaptor.forClass(ChatbotRequestDto.class);verify(ai).sendChatMessage(request.capture());
        assertNull(request.getValue().getContext().getRoom());
        assertNull(request.getValue().getContext().getRoomId());
        assertEquals(List.of(),request.getValue().getCandidateRooms());
    }
    @Test void authenticatedOwnerCanReadOwnPendingRoomAndSessionsAreAccountScoped() {
        Room hidden=room(RoomStatus.PENDING);
        User owner=hidden.getLandlord(); owner.setEmail("owner@example.test");owner.setRole(Role.LANDLORD);
        when(users.findByEmail(owner.getEmail())).thenReturn(Optional.of(owner));
        when(rooms.findById(hidden.getId())).thenReturn(Optional.of(hidden));
        when(rooms.findAvailableRecommendationRooms()).thenReturn(List.of());response();
        service.respond(input(hidden.getId().toString()),owner.getEmail());
        service.respond(input(hidden.getId().toString()),null);
        var request=ArgumentCaptor.forClass(ChatbotRequestDto.class);verify(ai,times(2)).sendChatMessage(request.capture());
        var own=request.getAllValues().get(0); var guest=request.getAllValues().get(1);
        assertEquals(hidden.getId().toString(),own.getContext().getRoomId());
        assertEquals(owner.getId().toString(),own.getUserId());
        assertNotEquals(own.getSessionId(),guest.getSessionId());
        assertNotEquals("browser-session",own.getSessionId());
    }
    @Test void unavailableAiDoesNotPretendToAnswer() {
        when(rooms.findAvailableRecommendationRooms()).thenReturn(List.of());
        when(ai.sendChatMessage(any())).thenReturn(Optional.empty());
        assertThrows(AppException.class,()->service.respond(input(null),null));
    }
    @Test void explicitPythonProviderTakesPrecedenceOverAnOpenAiKey() {
        org.springframework.test.util.ReflectionTestUtils.setField(service, "chatProvider", "python");
        when(openAi.isConfigured()).thenReturn(true);
        when(rooms.findAvailableRecommendationRooms()).thenReturn(List.of());
        response();

        assertEquals("reply", service.respond(input(null), null).getReply());
        service.history("browser-session", null);
        verify(ai).sendChatMessage(any());
        verify(ai).getChatbotHistory(anyString());
        verifyNoInteractions(openAi);
    }
}
