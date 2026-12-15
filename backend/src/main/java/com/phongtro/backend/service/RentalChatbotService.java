package com.phongtro.backend.service;

import com.phongtro.backend.client.AiServiceClient;
import com.phongtro.backend.client.OpenAiChatClient;
import com.phongtro.backend.dto.ai.*;
import com.phongtro.backend.entity.*;
import com.phongtro.backend.exception.*;
import com.phongtro.backend.repository.*;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.util.*;

@Service @RequiredArgsConstructor
public class RentalChatbotService {
    private final AiServiceClient ai;
    private final RoomRepository rooms;
    private final UserRepository users;
    private final OpenAiChatClient openAi;
    @org.springframework.beans.factory.annotation.Value("${app.ai-service.chat-provider:auto}")
    private String chatProvider = "auto";

    @Transactional(readOnly = true)
    public ChatbotResponseDto respond(ChatbotRequestDto input, String email) {
        User user = email == null ? null : users.findByEmail(email).orElse(null);
        ChatbotContextDto supplied = input.getContext();
        Room target = supplied == null ? null : readableRoom(supplied.getRoomId(), user);
        var context = ChatbotContextDto.builder()
                .roomId(target == null ? null : target.getId().toString())
                .room(target == null ? null : feature(target))
                .district(target == null ? supplied == null ? null : supplied.getDistrict() : target.getDistrict())
                .currentPage(supplied == null ? null : supplied.getCurrentPage()).build();
        boolean useOpenAi = useOpenAi();
        var candidates = rooms.findAvailableRecommendationRooms().stream()
                .filter(r -> r.getStatus() == RoomStatus.APPROVED && r.getPrice() != null && r.getPrice() > 0
                        && r.getArea() != null && r.getArea() > 0);
        if (useOpenAi) {
            String query = normalize(input.getMessage());
            String contextDistrict = normalize(context.getDistrict());
            candidates = candidates.sorted(Comparator.comparingInt((Room room) -> {
                if (target != null && room.getId().equals(target.getId())) return 0;
                String district = normalize(room.getDistrict());
                return !district.isEmpty() && (query.contains(district) || district.equals(contextDistrict)) ? 1 : 2;
            })).limit(20);
        }
        var request = ChatbotRequestDto.builder()
                .sessionId(scopedSession(input.getSessionId(), email))
                .userId(user == null ? null : user.getId().toString()).message(input.getMessage().trim()).context(context)
                .candidateRooms(candidates.map(this::feature).toList()).build();
        return (useOpenAi ? openAi.respond(request) : ai.sendChatMessage(request))
                .orElseThrow(() -> new AppException(ErrorCode.AI_UNAVAILABLE));
    }

    public List<Map<String, Object>> history(String session, String email) {
        String id = scopedSession(session, email);
        return useOpenAi() ? openAi.history(id) : ai.getChatbotHistory(id).orElse(List.of());
    }

    private boolean useOpenAi() {
        return !"python".equalsIgnoreCase(chatProvider) && openAi.isConfigured();
    }

    private static String normalize(String input) {
        return java.text.Normalizer.normalize(Objects.toString(input, "").strip().toLowerCase(Locale.ROOT),
                java.text.Normalizer.Form.NFD).replaceAll("\\p{M}", "").replace('đ', 'd');
    }

    private Room readableRoom(String id, User user) {
        if (id == null) return null;
        UUID uuid;
        try { uuid = UUID.fromString(id); } catch (IllegalArgumentException ex) { return null; }
        return rooms.findById(uuid).filter(r -> List.of(RoomStatus.APPROVED, RoomStatus.RESERVED, RoomStatus.RENTED).contains(r.getStatus())
                || user != null && (user.getRole() == Role.ADMIN || r.getLandlord().getId().equals(user.getId()))).orElse(null);
    }

    private ChatbotRoomDto feature(Room room) {
        String address = java.util.stream.Stream.of(room.getAddress(), room.getWard(), room.getDistrict(), room.getCity())
                .filter(v -> v != null && !v.isBlank()).collect(java.util.stream.Collectors.joining(", "));
        return ChatbotRoomDto.builder().roomId(room.getId().toString()).title(room.getTitle()).price(room.getPrice())
                .area(room.getArea()).district(room.getDistrict()).address(address)
                .amenityAliases(room.getAmenities().stream().flatMap(a -> java.util.Arrays.stream(a.getAliases())).toList())
                .amenities(room.getAmenities().stream().map(Amenity::getName).sorted().toList()).build();
    }

    private String scopedSession(String session, String email) {
        if (session == null || session.isBlank() || session.length() > 200) throw new AppException(ErrorCode.VALIDATION_FAILED);
        try {
            return HexFormat.of().formatHex(MessageDigest.getInstance("SHA-256").digest(
                    ((email == null ? "guest" : email) + ":" + session).getBytes(StandardCharsets.UTF_8)));
        } catch (java.security.NoSuchAlgorithmException ex) { throw new IllegalStateException(ex); }
    }
}
