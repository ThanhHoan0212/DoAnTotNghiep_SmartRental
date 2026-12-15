package com.phongtro.backend.entity;

import lombok.Getter;

@Getter
public enum InvoiceStatus {
    DRAFT("Bản nháp"),
    ISSUED("Đã phát hành - Chờ thanh toán"),
    PAID("Đã thanh toán"),
    REVIEW("Cần đối soát"),
    OVERDUE("Quá hạn thanh toán"),
    CANCELLED("Đã hủy");

    private final String displayName;

    InvoiceStatus(String displayName) {
        this.displayName = displayName;
    }
}
