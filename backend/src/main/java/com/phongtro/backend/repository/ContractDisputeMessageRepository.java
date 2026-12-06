package com.phongtro.backend.repository;

import com.phongtro.backend.entity.ContractDisputeMessage;
import org.springframework.data.jpa.repository.JpaRepository;

import java.util.List;
import java.util.UUID;

public interface ContractDisputeMessageRepository extends JpaRepository<ContractDisputeMessage, UUID> {
    List<ContractDisputeMessage> findByDisputeIdOrderByCreatedAtAsc(UUID disputeId);
}
