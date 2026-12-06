package com.phongtro.backend.entity;

import lombok.Getter;

@Getter
public enum WaterCalculationType {
    BY_METER("Theo đồng hồ nước (m³)"),
    PER_PERSON("Theo số người ở"),
    FIXED_ROOM("Khoán cố định theo phòng");

    private final String displayName;

    WaterCalculationType(String displayName) {
        this.displayName = displayName;
    }
}
