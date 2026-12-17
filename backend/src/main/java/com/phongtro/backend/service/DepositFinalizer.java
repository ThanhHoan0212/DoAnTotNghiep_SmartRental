package com.phongtro.backend.service;

import com.phongtro.backend.entity.Contract;
import com.phongtro.backend.entity.ContractStatus;
import com.phongtro.backend.entity.Room;
import java.time.Instant;
import java.time.ZoneId;
import java.time.format.DateTimeFormatter;
import java.util.Locale;
import java.util.UUID;

public final class DepositFinalizer {
    private DepositFinalizer() {}

    public static void apply(Contract contract, Room room, String reference) {
        Instant now = Instant.now();
        contract.setDepositPaidAt(now);
        contract.setPaymentReference(reference);
        contract.setFormalizedAt(now);
        String period = now.atZone(ZoneId.of("Asia/Ho_Chi_Minh")).format(DateTimeFormatter.ofPattern("yyyyMM"));
        contract.setContractCode("HD-" + period + "-" + UUID.randomUUID().toString().substring(0, 8).toUpperCase(Locale.ROOT));
        contract.setSignatureDeadline(ContractDocument.deadline(contract));

        String document = RentalAgreementText.forSigning(contract, room);
        contract.setDocumentContent(document);
        contract.setDocumentHash(ContractDocument.hash(document));
        contract.setStatus(ContractStatus.AWAITING_SIGNATURES);
    }
}
