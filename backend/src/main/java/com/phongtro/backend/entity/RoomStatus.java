package com.phongtro.backend.entity;

public enum RoomStatus {
    PENDING,
    APPROVED,
    REJECTED,
    HIDDEN,
    RESERVED,
    RENTED;

    // Public details and saved lists can include occupied rooms. Search requires APPROVED.
    public static final java.util.Set<RoomStatus> PUBLIC_STATUSES = java.util.Set.of(APPROVED, RESERVED, RENTED);
}
