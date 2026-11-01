package com.phongtro.backend.entity;

import lombok.Getter;

@Getter
public enum DisputeMessageType {
    STATEMENT("Lập luận / Đối chất"),
    PROPOSAL("Đề xuất phương án xử lý / bồi thường"),
    MEDIATION_NOTE("Ý kiến / Hướng dẫn của Hòa giải viên"),
    MEDIATION_MINUTES("Biên bản hòa giải chính thức"),
    SYSTEM_LOG("Nhật ký hệ thống");

    private final String displayName;

    DisputeMessageType(String displayName) {
        this.displayName = displayName;
    }
}
