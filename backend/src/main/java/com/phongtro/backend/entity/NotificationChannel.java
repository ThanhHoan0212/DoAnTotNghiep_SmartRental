package com.phongtro.backend.entity;

import lombok.Getter;
import lombok.RequiredArgsConstructor;

@Getter
@RequiredArgsConstructor
public enum NotificationChannel {
    IN_APP("Hệ thống Web"),
    EMAIL("Email"),
    SMS("Tin nhắn SMS/Zalo");

    private final String displayName;
}
