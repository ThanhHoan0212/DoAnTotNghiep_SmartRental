package com.phongtro.backend.entity;

import lombok.Getter;

@Getter
public enum DisputeType {
    DEPOSIT("Tranh chấp tiền đặt cọc"),
    RENT("Tranh chấp tiền thuê nhà"),
    UTILITIES_SERVICES("Tranh chấp tiền điện, nước và dịch vụ"),
    PROPERTY_DAMAGE("Hư hỏng tài sản"),
    CONTRACT_BREACH("Vi phạm nghĩa vụ hợp đồng"),
    COMMITMENT_VIOLATION("Không thực hiện đúng cam kết"),
    HANDOVER_RETURN("Tranh chấp khi bàn giao và trả nhà"),
    OTHER("Tranh chấp phát sinh khác");

    private final String displayName;

    DisputeType(String displayName) {
        this.displayName = displayName;
    }
}
