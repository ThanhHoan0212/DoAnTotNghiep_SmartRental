package com.phongtro.backend.service;

import com.phongtro.backend.dto.contract.ContractDetailDtos.ContractActivityLogResponse;
import com.phongtro.backend.dto.contract.ContractDetailDtos.ContractFinancialSummaryResponse;
import com.phongtro.backend.entity.Contract;
import com.phongtro.backend.entity.User;

import java.util.List;
import java.util.UUID;

public interface ContractActivityLogService {

    void logActivity(Contract contract, User actor, String actionType, String title, String description, String metadataJson);

    List<ContractActivityLogResponse> getContractActivities(UUID contractId, String userEmail);

    ContractFinancialSummaryResponse getFinancialSummary(UUID contractId, String userEmail);
}
