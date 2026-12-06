package com.phongtro.backend.entity;

import lombok.Getter;

@Getter
public enum DisputeStatus {
    OPEN("Mới tạo - Chờ phản hồi"),
    RESPONDED("Đã phản hồi / đối chất"),
    NEGOTIATING("Đang tự thương lượng"),
    MEDIATION_REQUESTED("Yêu cầu BQT hỗ trợ hòa giải"),
    IN_MEDIATION("BQT đang chủ trì hòa giải"),
    RESOLVED("Đã hòa giải / thương lượng thành"),
    UNRESOLVED("Hòa giải không thành - Chuyển Tòa án"),
    CANCELLED("Đã rút yêu cầu tranh chấp");

    private final String displayName;

    DisputeStatus(String displayName) {
        this.displayName = displayName;
    }
}
