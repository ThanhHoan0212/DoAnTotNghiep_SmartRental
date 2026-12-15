package com.phongtro.backend.dto.response;

import com.phongtro.backend.entity.ContractStatus;

import java.time.Duration;
import java.time.Instant;
import java.util.Set;
import java.util.UUID;

/** Only the signed-in tenant's request for this listing. An open request has no automatic retry time. */
public record RentalRequestState(UUID id, ContractStatus status, Instant createdAt) {
    public static final Duration WINDOW = Duration.ofHours(24);
    public static final Set<ContractStatus> OPEN = Set.of(ContractStatus.PENDING, ContractStatus.AWAITING_DEPOSIT,
            ContractStatus.AWAITING_SIGNATURES, ContractStatus.ACTIVE);

    public Instant getRetryAt() {
        return OPEN.contains(status) ? null : createdAt.plus(WINDOW);
    }
}
