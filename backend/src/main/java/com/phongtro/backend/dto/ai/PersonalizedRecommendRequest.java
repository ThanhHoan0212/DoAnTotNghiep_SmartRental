package com.phongtro.backend.dto.ai;

import com.fasterxml.jackson.annotation.JsonProperty;
import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.Positive;
import jakarta.validation.constraints.Size;
import lombok.AllArgsConstructor;
import lombok.Builder;
import lombok.Data;
import lombok.NoArgsConstructor;

import java.util.List;

@Data
@Builder
@NoArgsConstructor
@AllArgsConstructor
public class PersonalizedRecommendRequest {

    @JsonProperty("user_id")
    private Object userId;

    @JsonProperty("viewed_room_ids")
    @Size(max = 100)
    private List<Object> viewedRoomIds;

    @JsonProperty("favorite_room_ids")
    @Size(max = 100)
    private List<Object> favoriteRoomIds;

    @JsonProperty("preferred_districts")
    private List<String> preferredDistricts;

    @JsonProperty("target_room_id")
    private Object targetRoomId;

    @JsonProperty("preferred_district")
    private String preferredDistrict;

    @JsonProperty("preferred_max_price")
    @Positive
    private Double preferredMaxPrice;

    @JsonProperty("candidate_rooms")
    private List<RecommendationRoomFeature> candidateRooms;

    @JsonProperty("reference_rooms")
    private List<RecommendationRoomFeature> referenceRooms;

    @Min(1)
    @Max(50)
    private Integer limit;
}

