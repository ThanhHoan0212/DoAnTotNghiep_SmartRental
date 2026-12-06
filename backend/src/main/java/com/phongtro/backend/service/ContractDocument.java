package com.phongtro.backend.service;

import com.phongtro.backend.entity.Contract;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.time.*;
import java.util.HexFormat;

public final class ContractDocument {
    private ContractDocument() {}
    public static String hash(String content) {
        try {
            return HexFormat.of().formatHex(MessageDigest.getInstance("SHA-256").digest(content.getBytes(StandardCharsets.UTF_8)));
        } catch (java.security.NoSuchAlgorithmException ex) { throw new IllegalStateException(ex); }
    }
    public static Instant deadline(Contract contract) {
        if (contract.getSignatureDeadline() != null) return contract.getSignatureDeadline();
        Instant end = contract.getEndDate().plusDays(1).atStartOfDay(ZoneId.of("Asia/Ho_Chi_Minh")).toInstant();
        Instant paid = contract.getDepositPaidAt();
        Instant grace = (paid != null ? paid : Instant.now()).plus(Duration.ofHours(72));
        return grace.isBefore(end) ? grace : end;
    }
}
