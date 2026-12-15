package com.phongtro.backend.dto.ai;

import com.fasterxml.jackson.annotation.JsonProperty;
import lombok.*;
import java.util.List;

@Data @Builder @NoArgsConstructor @AllArgsConstructor
public class ChatbotRoomDto {
    @JsonProperty("room_id") private String roomId;
    private String title;
    private String district;
    private Double price;
    private Double area;
    private String address;
    private List<String> amenities;
    @JsonProperty("amenity_aliases")
    private List<String> amenityAliases;
}
