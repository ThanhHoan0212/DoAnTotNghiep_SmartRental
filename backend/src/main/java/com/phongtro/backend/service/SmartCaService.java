package com.phongtro.backend.service;

import com.phongtro.backend.dto.smartca.*;

import java.util.List;
import java.util.UUID;

public interface SmartCaService {

    SmartCaInitiateResponse initiateSigning(UUID contractId, String userEmail, SmartCaInitiateRequest request);

    SmartCaStatusResponse confirmSigning(UUID contractId, String userEmail, SmartCaConfirmRequest request);

    SmartCaStatusResponse getSigningStatus(UUID contractId, String userEmail, String transactionId);

    List<SmartCaCertificateInfo> getCertificates(String userEmail);
    SmartCaStatusResponse cancelSigning(UUID contractId, String email, String transactionId);
    SmartCaInitiateResponse currentSigning(UUID contractId, String email);
    byte[] document(UUID contractId, String email);
    byte[] readingCopy(UUID contractId, String email);
    java.util.Map<String,Object> documentInfo(UUID contractId, String email);
    java.util.Map<String,Object> capabilities();
    // Internal scheduled reconciliation; never initiates or confirms a remote signing request.
    void refreshPendingSigning(String transactionId);
}
