package com.phongtro.backend.repository;

import com.phongtro.backend.entity.ContractDisputeAttachment;
import org.springframework.data.jpa.repository.JpaRepository;

import java.util.List;
import java.util.UUID;

public interface ContractDisputeAttachmentRepository extends JpaRepository<ContractDisputeAttachment, UUID> {
    List<ContractDisputeAttachment> findByDisputeIdOrderByCreatedAtAsc(UUID disputeId);
}
