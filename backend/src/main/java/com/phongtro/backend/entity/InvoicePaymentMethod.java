package com.phongtro.backend.entity;

import lombok.Getter;

@Getter
public enum InvoicePaymentMethod {
    VNPAY("Cổng thanh toán trực tuyến VNPAY"),
    CASH("Tiền mặt"),
    BANK_TRANSFER("Chuyển khoản ngân hàng trực tiếp");

    private final String displayName;

    InvoicePaymentMethod(String displayName) {
        this.displayName = displayName;
    }
}
