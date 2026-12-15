package com.phongtro.backend.dto.ai;

import com.fasterxml.jackson.annotation.JsonProperty;
import lombok.*;
import java.util.List;

@Data
@Builder
@NoArgsConstructor
@AllArgsConstructor
public class RecommendationRoomFeature {
    @JsonProperty("room_id")
    private String roomId;
    private String title;
    private String district;
    private Double price;
    private Double area;
    private List<String> amenities;
    @JsonProperty("search_matches")
    @Builder.Default
    private List<String> searchMatches = List.of();
}
