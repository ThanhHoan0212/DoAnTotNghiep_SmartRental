package com.phongtro.backend.repository;

import com.phongtro.backend.entity.ContractDispute;
import com.phongtro.backend.entity.DisputeStatus;
import com.phongtro.backend.entity.DisputeType;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.JpaSpecificationExecutor;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import java.util.List;
import java.util.Optional;
import java.util.UUID;

public interface ContractDisputeRepository extends JpaRepository<ContractDispute, UUID>, JpaSpecificationExecutor<ContractDispute> {

    List<ContractDispute> findByContractIdOrderByCreatedAtDesc(UUID contractId);

    Optional<ContractDispute> findByDisputeCode(String disputeCode);

    @Query("SELECT d FROM ContractDispute d WHERE d.contract.id = :contractId AND d.closureRequestId = :closureRequestId")
    List<ContractDispute> findByContractIdAndClosureRequestId(@Param("contractId") UUID contractId, @Param("closureRequestId") UUID closureRequestId);

    @Query("SELECT d FROM ContractDispute d WHERE (d.creator.id = :userId OR d.respondent.id = :userId) " +
           "AND (:status IS NULL OR d.status = :status) ORDER BY d.updatedAt DESC")
    Page<ContractDispute> findMyDisputes(@Param("userId") UUID userId, @Param("status") DisputeStatus status, Pageable pageable);

    @Query("SELECT d FROM ContractDispute d WHERE (:status IS NULL OR d.status = :status) " +
           "AND (:type IS NULL OR d.disputeType = :type) ORDER BY d.updatedAt DESC")
    Page<ContractDispute> findAllAdmin(@Param("status") DisputeStatus status, @Param("type") DisputeType type, Pageable pageable);
}
