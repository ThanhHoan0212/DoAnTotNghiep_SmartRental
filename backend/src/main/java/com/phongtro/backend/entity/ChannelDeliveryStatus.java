package com.phongtro.backend.entity;

import lombok.Getter;
import lombok.RequiredArgsConstructor;

@Getter
@RequiredArgsConstructor
public enum ChannelDeliveryStatus {
    SUCCESS("Thành công"),
    FAILED("Thất bại"),
    SIMULATED("Đã mô phỏng"),
    SKIPPED("Bỏ qua theo cài đặt");

    private final String displayName;
}
