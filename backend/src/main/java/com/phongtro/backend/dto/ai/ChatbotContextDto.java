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
public class ChatbotContextDto {

    @JsonProperty("room_id")
    private String roomId;

    private String district;

    @JsonProperty("current_page")
    private String currentPage;
    private ChatbotRoomDto room;
}
