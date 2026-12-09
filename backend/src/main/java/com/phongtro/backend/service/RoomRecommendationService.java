package com.phongtro.backend.service;

import com.phongtro.backend.client.AiServiceClient;
import com.phongtro.backend.dto.ai.*;
import com.phongtro.backend.entity.*;
import com.phongtro.backend.exception.AppException;
import com.phongtro.backend.exception.ErrorCode;
import com.phongtro.backend.repository.*;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.util.*;
import java.util.stream.Collectors;

@Service
@RequiredArgsConstructor
public class RoomRecommendationService {
    private final RoomRepository roomRepository;
    private final UserRepository userRepository;
    private final FavoriteRepository favoriteRepository;
    private final AiServiceClient aiServiceClient;

    @Transactional(readOnly = true)
    public RecommendationResponse recommend(String email, Integer requestedLimit, PersonalizedRecommendRequest context) {
        int limit = requestedLimit == null ? 10 : requestedLimit;
        if (limit < 1 || limit > 50) {
            throw new AppException(ErrorCode.VALIDATION_FAILED, "Số phòng gợi ý phải từ 1 đến 50");
        }
        User user = email == null ? null : userRepository.findByEmail(email).orElse(null);
        String userId = user == null ? "guest" : user.getId().toString();
        List<Room> available = roomRepository.findAvailableRecommendationRooms();
        Map<String, Room> candidates = new LinkedHashMap<>();
        available.stream().filter(room -> room.getStatus() == RoomStatus.APPROVED)
                .forEach(room -> candidates.put(room.getId().toString(), room));

        // Identity and persisted favorites always come from the authenticated account.
        // Caller-supplied UUIDs only describe public room context, never another user's profile.
        List<UUID> favoriteIds = user == null ? publicIds(context == null ? null : context.getFavoriteRoomIds(), candidates)
                : favoriteRepository.findFavoriteRoomIdsByUser(user);
        List<UUID> viewedIds = publicIds(context == null ? null : context.getViewedRoomIds(), candidates);
        if (context != null && context.getTargetRoomId() != null) {
            viewedIds = new ArrayList<>(viewedIds);
            viewedIds.addAll(publicIds(List.of(context.getTargetRoomId()), candidates));
        }
        Set<UUID> referenceIds = new LinkedHashSet<>(favoriteIds);
        referenceIds.addAll(viewedIds);
        List<Room> references = referenceIds.isEmpty() ? List.of() : roomRepository.findRecommendationReferences(referenceIds);
        String district = context == null ? null : context.getPreferredDistrict();
        if ((district == null || district.isBlank()) && context != null && context.getPreferredDistricts() != null) {
            district = context.getPreferredDistricts().stream().filter(Objects::nonNull)
                    .filter(value -> !value.isBlank()).findFirst().orElse(null);
        }
        PersonalizedRecommendRequest request = PersonalizedRecommendRequest.builder()
                .userId(userId).limit(limit)
                .favoriteRoomIds(favoriteIds.stream().map(id -> (Object) id.toString()).toList())
                .viewedRoomIds(viewedIds.stream().distinct().map(id -> (Object) id.toString()).toList())
                .preferredDistrict(district)
                .preferredMaxPrice(context == null ? null : context.getPreferredMaxPrice())
                .candidateRooms(candidates.values().stream().map(this::feature).toList())
                .referenceRooms(references.stream().map(this::feature).toList())
                .build();

        if (candidates.isEmpty()) return empty(userId, "cold_start_available");
        return aiServiceClient.getPersonalizedRecommendations(request)
                .map(response -> sanitize(response, userId, candidates, favoriteIds, limit))
                .orElseGet(() -> recommendAvailable(request, userId, candidates, favoriteIds, limit));
    }

    private RecommendationResponse recommendAvailable(PersonalizedRecommendRequest request, String userId,
                                                        Map<String, Room> candidates, List<UUID> favorites, int limit) {
        String district = request.getPreferredDistrict();
        Double maxPrice = request.getPreferredMaxPrice();
        Set<UUID> saved = new HashSet<>(favorites);
        List<Object> matches = candidates.values().stream()
                .filter(room -> !saved.contains(room.getId()))
                .filter(room -> maxPrice == null || room.getPrice() != null && room.getPrice() <= maxPrice)
                .sorted(Comparator.comparing((Room room) -> district != null && !district.equalsIgnoreCase(room.getDistrict()))
                        .thenComparing(room -> room.getPrice(), Comparator.nullsLast(Comparator.naturalOrder()))
                        .thenComparing(Room::getId))
                .limit(limit).map(room -> (Object) room.getId().toString()).toList();
        return sanitize(RecommendationResponse.builder().strategy("available_rooms").recommendedRoomIds(matches).build(),
                userId, candidates, favorites, limit);
    }

    private List<UUID> publicIds(List<Object> ids, Map<String, Room> candidates) {
        if (ids == null) return List.of();
        return ids.stream().filter(Objects::nonNull).map(Object::toString)
                .filter(candidates::containsKey).distinct().limit(100).map(UUID::fromString).toList();
    }

    private RecommendationRoomFeature feature(Room room) {
        return RecommendationRoomFeature.builder().roomId(room.getId().toString())
                .title(room.getTitle()).district(room.getDistrict()).price(room.getPrice()).area(room.getArea())
                .amenities(room.getAmenities().stream().map(Amenity::getName).sorted().toList()).build();
    }

    private RecommendationResponse sanitize(RecommendationResponse response, String userId,
                                             Map<String, Room> candidates, List<UUID> favorites, int limit) {
        Set<String> excluded = favorites.stream().map(UUID::toString).collect(Collectors.toSet());
        Map<String, RecommendationItemDto> details = new LinkedHashMap<>();
        if (response.getRecommendations() != null) response.getRecommendations().stream()
                .filter(Objects::nonNull).filter(item -> item.getRoomId() != null)
                .forEach(item -> details.putIfAbsent(item.getRoomId().toString(), item));
        List<Object> ids = response.getRecommendedRoomIds();
        if (ids == null || ids.isEmpty()) ids = new ArrayList<>(details.keySet());
        List<RecommendationItemDto> items = new ArrayList<>();
        Set<String> seen = new HashSet<>();
        for (Object rawId : ids) {
            if (rawId == null) continue;
            String id = rawId.toString();
            Room room = candidates.get(id);
            if (room == null || excluded.contains(id) || !seen.add(id)) continue;
            RecommendationItemDto detail = details.get(id);
            Double score = detail == null ? null : detail.getScore();
            items.add(RecommendationItemDto.builder().roomId(id).title(room.getTitle())
                    .district(room.getDistrict()).price(room.getPrice()).area(room.getArea())
                    .score(score == null || !Double.isFinite(score) ? 0.0 : Math.max(0.0, Math.min(1.0, score)))
                    .reason(detail == null ? "Phòng đang còn trống trong danh sách hiện tại." : detail.getReason())
                    .matchFactors(detail == null ? null : detail.getMatchFactors()).build());
            if (items.size() == limit) break;
        }
        return RecommendationResponse.builder().userId(userId).strategy(response.getStrategy())
                .recommendations(items).recommendedRoomIds(items.stream().map(RecommendationItemDto::getRoomId).toList()).build();
    }

    private RecommendationResponse empty(String userId, String strategy) {
        return RecommendationResponse.builder().userId(userId).strategy(strategy)
                .recommendedRoomIds(List.of()).recommendations(List.of()).build();
    }
}
