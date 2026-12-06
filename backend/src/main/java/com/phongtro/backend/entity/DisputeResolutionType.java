package com.phongtro.backend.entity;

import lombok.Getter;

@Getter
public enum DisputeResolutionType {
    MUTUAL_AGREEMENT("Hai bên tự thỏa thuận thành công"),
    MEDIATED_SUCCESS("Hòa giải thành công qua SmartRental"),
    ESCALATED_TO_COURT("Hòa giải không thành - Lập biên bản khởi kiện Tòa án"),
    WITHDRAWN("Bên khiếu nại chủ động rút yêu cầu"),
    DISMISSED("Bác bỏ khiếu nại");

    private final String displayName;

    DisputeResolutionType(String displayName) {
        this.displayName = displayName;
    }
}
