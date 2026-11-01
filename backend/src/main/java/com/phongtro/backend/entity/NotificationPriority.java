package com.phongtro.backend.entity;

import lombok.Getter;
import lombok.RequiredArgsConstructor;

@Getter
@RequiredArgsConstructor
public enum NotificationPriority {
    LOW("Thấp"),
    NORMAL("Bình thường"),
    HIGH("Quan trọng"),
    URGENT("Khẩn cấp");

    private final String displayName;
}
