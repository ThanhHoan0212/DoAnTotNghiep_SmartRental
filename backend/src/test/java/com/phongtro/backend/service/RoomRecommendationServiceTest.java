package com.phongtro.backend.service;

import com.phongtro.backend.client.AiServiceClient;
import com.phongtro.backend.dto.ai.*;
import com.phongtro.backend.entity.*;
import com.phongtro.backend.repository.*;
import com.phongtro.backend.exception.AppException;
import org.junit.jupiter.api.Test;
import org.mockito.ArgumentCaptor;
import java.util.*;
import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.Mockito.*;
import static org.mockito.ArgumentMatchers.any;

class RoomRecommendationServiceTest {
    final RoomRepository rooms = mock(RoomRepository.class);
    final UserRepository users = mock(UserRepository.class);
    final FavoriteRepository favorites = mock(FavoriteRepository.class);
    final AiServiceClient ai = mock(AiServiceClient.class);
    final RoomRecommendationService service = new RoomRecommendationService(rooms, users, favorites, ai,
            mock(com.phongtro.backend.repository.SearchHistoryRepository.class));

    Room room(RoomStatus status) {
        return Room.builder().id(UUID.randomUUID()).status(status).title("Room")
                .price(3000000.0).area(25.0).district("A").build();
    }

    @Test void usesAuthenticatedIdentityAndDatabaseFavoritesAndFiltersAiIds() {
        User user = User.builder().id(UUID.randomUUID()).build();
        Room saved = room(RoomStatus.APPROVED), available = room(RoomStatus.APPROVED), rented = room(RoomStatus.RENTED);
        when(users.findByEmail("self@example.test")).thenReturn(Optional.of(user));
        when(rooms.findAvailableRecommendationRooms()).thenReturn(List.of(saved, available, rented));
        when(favorites.findFavoriteRoomIdsByUser(user, RoomStatus.PUBLIC_STATUSES)).thenReturn(List.of(saved.getId()));
        when(rooms.findRecommendationReferences(any())).thenReturn(List.of(saved));
        when(ai.getPersonalizedRecommendations(any())).thenReturn(Optional.of(RecommendationResponse.builder()
                .strategy("content_based").recommendedRoomIds(List.of("synthetic-1", saved.getId().toString(),
                        rented.getId().toString(), available.getId().toString())).build()));
        var result = service.recommend("self@example.test", 4,
                PersonalizedRecommendRequest.builder().userId("forged-user").build());
        assertEquals(user.getId().toString(), result.getUserId());
        assertEquals(List.of(available.getId().toString()), result.getRecommendedRoomIds());
        var request = ArgumentCaptor.forClass(PersonalizedRecommendRequest.class);
        verify(ai).getPersonalizedRecommendations(request.capture());
        assertEquals(List.of(saved.getId().toString()), request.getValue().getFavoriteRoomIds());
        assertEquals(2, request.getValue().getCandidateRooms().size());
    }

    @Test void previouslyViewedPrivateEditsAreNotSentToTheRanker() {
        var user = User.builder().id(UUID.randomUUID()).build();
        var hidden = room(RoomStatus.HIDDEN);
        when(users.findByEmail("viewer")).thenReturn(Optional.of(user));
        when(rooms.findAvailableRecommendationRooms()).thenReturn(List.of(room(RoomStatus.APPROVED)));
        when(rooms.recentViews("user:" + user.getId())).thenReturn(List.of(hidden.getId()));
        when(rooms.findRecommendationReferences(any())).thenReturn(List.of(hidden));
        service.recommend("viewer", 4, null);
        var request = ArgumentCaptor.forClass(PersonalizedRecommendRequest.class);
        verify(ai).getPersonalizedRecommendations(request.capture());
        assertTrue(request.getValue().getViewedRoomIds().isEmpty());
        assertTrue(request.getValue().getReferenceRooms().isEmpty());
    }

    @Test void aiOutageIsExplicitAndDoesNotInventRecommendations() {
        var room = room(RoomStatus.APPROVED);
        when(rooms.findAvailableRecommendationRooms()).thenReturn(List.of(room));
        when(ai.getPersonalizedRecommendations(any())).thenReturn(Optional.empty());
        var result = service.recommend(null, 4, null);
        assertEquals("available_rooms", result.getStrategy());
        assertEquals(List.of(room.getId().toString()), result.getRecommendedRoomIds());
    }

    @Test void validatesLimitBeforeCallingAi() {
        assertThrows(AppException.class, () -> service.recommend(null, 51, null));
        verifyNoInteractions(ai, rooms);
    }

    @Test void multipleDistrictsAndBudgetApplyEvenIfAiIsUnavailableOrReturnsOtherIds() {
        Room first = room(RoomStatus.APPROVED), second = room(RoomStatus.APPROVED);
        Room wrongDistrict = room(RoomStatus.APPROVED), tooExpensive = room(RoomStatus.APPROVED);
        second.setDistrict("B");
        wrongDistrict.setDistrict("C");
        tooExpensive.setPrice(4_000_000d);
        when(rooms.findAvailableRecommendationRooms()).thenReturn(List.of(first, second, wrongDistrict, tooExpensive));
        when(ai.getPersonalizedRecommendations(any())).thenReturn(Optional.empty())
                .thenReturn(Optional.of(RecommendationResponse.builder().recommendedRoomIds(List.of(
                    wrongDistrict.getId(), tooExpensive.getId(), second.getId())).build()));
        var filters = PersonalizedRecommendRequest.builder().preferredDistricts(List.of(" A ", "b"))
                .preferredMaxPrice(3_000_000d).build();
        var offline = service.recommend(null, 4, filters);
        assertEquals(Set.of(first.getId().toString(), second.getId().toString()),
                new HashSet<>(offline.getRecommendedRoomIds()));
        assertEquals(List.of(second.getId().toString()), service.recommend(null, 4, filters).getRecommendedRoomIds());
    }

    @Test void recommendationsForARoomDoNotIncludeItself() {
        Room current = room(RoomStatus.APPROVED), other = room(RoomStatus.APPROVED);
        when(rooms.findAvailableRecommendationRooms()).thenReturn(List.of(current, other));
        when(rooms.findRecommendationReferences(any())).thenReturn(List.of(current));
        when(ai.getPersonalizedRecommendations(any())).thenReturn(Optional.empty());
        var result = service.recommend(null, 4, PersonalizedRecommendRequest.builder()
                .targetRoomId(current.getId().toString()).build());
        assertEquals(List.of(other.getId().toString()), result.getRecommendedRoomIds());
    }
}
