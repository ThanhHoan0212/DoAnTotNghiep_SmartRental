package com.phongtro.backend.dto.ai;

import com.fasterxml.jackson.annotation.JsonIgnoreProperties;
import com.fasterxml.jackson.annotation.JsonProperty;
import lombok.AllArgsConstructor;
import lombok.Builder;
import lombok.Data;
import lombok.NoArgsConstructor;

import java.util.List;
import java.util.Map;

@Data
@Builder
@NoArgsConstructor
@AllArgsConstructor
@JsonIgnoreProperties(ignoreUnknown = true)
public class ChatbotResponseDto {

    private String reply;

    private String intent;

    private Double confidence;

    @JsonProperty("suggested_rooms")
    private List<Object> suggestedRooms;
    private List<Map<String, Object>> sources;
    @JsonProperty("follow_up_questions")
    private List<String> followUpQuestions;
    private Map<String, Object> entities;
}
