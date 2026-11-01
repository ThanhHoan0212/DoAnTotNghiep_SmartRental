package com.phongtro.backend.entity;

import lombok.Getter;
import lombok.RequiredArgsConstructor;

@Getter
@RequiredArgsConstructor
public enum NotificationType {
    INVOICE("Hóa đơn & Tiền trọ"),
    CONTRACT("Hợp đồng & Ký số"),
    PAYMENT("Thanh toán & Cọc"),
    DISPUTE("Tranh chấp"),
    CHAT("Tin nhắn"),
    SYSTEM("Hệ thống & Cảnh báo");

    private final String displayName;
}
