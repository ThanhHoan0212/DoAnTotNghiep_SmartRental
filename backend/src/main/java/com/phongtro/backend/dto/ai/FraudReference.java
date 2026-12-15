package com.phongtro.backend.dto.ai;

import com.fasterxml.jackson.annotation.JsonProperty;
import java.util.UUID;

public record FraudReference(@JsonProperty("room_id") UUID roomId, String title, String description) {}
