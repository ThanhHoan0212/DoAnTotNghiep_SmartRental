package com.phongtro.backend.dto.ai;

import com.fasterxml.jackson.annotation.JsonProperty;
import lombok.AllArgsConstructor;
import lombok.Builder;
import lombok.Data;
import lombok.NoArgsConstructor;

@Data
@Builder
@NoArgsConstructor
@AllArgsConstructor
public class FraudCheckRequest {
    @JsonProperty(value = "room_id", access = JsonProperty.Access.READ_ONLY)
    private java.util.UUID roomId;

    @JsonProperty(value = "reference_listings", access = JsonProperty.Access.READ_ONLY)
    private java.util.List<FraudReference> referenceListings;

    private String title;
    private String description;
    private Double price;
    private Double area;
    private String district;
    private String address;

    @JsonProperty("image_urls")
    private java.util.List<String> imageUrls;

    @JsonProperty("landlord_id")
    private Long landlordId;

    @JsonProperty("room_type")
    private String roomType;
}
