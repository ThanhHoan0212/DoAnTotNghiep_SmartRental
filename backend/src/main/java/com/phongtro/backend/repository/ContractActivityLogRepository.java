package com.phongtro.backend.repository;

import com.phongtro.backend.entity.ContractActivityLog;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.stereotype.Repository;

import java.util.List;
import java.util.UUID;

@Repository
public interface ContractActivityLogRepository extends JpaRepository<ContractActivityLog, UUID> {

    List<ContractActivityLog> findByContractIdOrderByCreatedAtDesc(UUID contractId);

    List<ContractActivityLog> findByContractIdOrderByCreatedAtAsc(UUID contractId);

    long countByContractId(UUID contractId);
}
