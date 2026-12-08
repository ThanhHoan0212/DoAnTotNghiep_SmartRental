package com.phongtro.backend.repository;
import com.phongtro.backend.entity.SmartCaTransaction;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.repository.query.Param;
import org.springframework.data.domain.Pageable;
import org.springframework.transaction.annotation.Transactional;
import java.time.Instant;
import java.util.*;
public interface SmartCaTransactionRepository extends JpaRepository<SmartCaTransaction,String> {
    List<SmartCaTransaction> findByContractIdOrderByRequestedAtDesc(UUID contractId);
    @Query("select t.contractId from SmartCaTransaction t where t.id = :id")
    Optional<UUID> findContractIdById(@Param("id") String id);
    @Query("select t.id from SmartCaTransaction t where t.sandbox = false and t.status in :statuses and t.nextCheckAt <= :now order by t.nextCheckAt, t.requestedAt")
    List<String> findDueIds(@Param("statuses") Collection<SmartCaTransaction.Status> statuses, @Param("now") Instant now, Pageable page);
    @Transactional @Modifying
    @Query("update SmartCaTransaction t set t.nextCheckAt = :next where t.id = :id and t.status in :statuses")
    int reschedulePending(@Param("id") String id, @Param("next") Instant next, @Param("statuses") Collection<SmartCaTransaction.Status> statuses);
}
