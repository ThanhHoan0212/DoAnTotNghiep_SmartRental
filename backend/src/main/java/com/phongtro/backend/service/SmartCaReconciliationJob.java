package com.phongtro.backend.service;

import com.phongtro.backend.entity.SmartCaTransaction.Status;
import com.phongtro.backend.repository.SmartCaTransactionRepository;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.data.domain.PageRequest;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;
import java.time.Instant;
import java.util.List;

@Slf4j @Component @RequiredArgsConstructor
public class SmartCaReconciliationJob {
    private static final List<Status> PENDING = List.of(Status.INITIATING, Status.PENDING);
    private final SmartCaTransactionRepository transactions;
    private final SmartCaService signing;

    @Scheduled(fixedDelayString="${app.vnpt-smartca.polling-interval-ms:5000}", initialDelay=15000)
    public void refreshPending() {
        List<String> due;
        try { due=transactions.findDueIds(PENDING,Instant.now(),PageRequest.of(0,10)); }
        catch (RuntimeException ex) { log.warn("SmartCA reconciliation could not load pending requests ({})",ex.getClass().getSimpleName()); return; }
        for (String id : due) {
            try { signing.refreshPendingSigning(id); }
            catch (RuntimeException ex) {
                // The signing transaction has rolled back. Reschedule separately, without changing any evidence.
                try { transactions.reschedulePending(id,Instant.now().plusSeconds(60),PENDING); }
                catch (RuntimeException retryError) { log.warn("SmartCA reconciliation could not reschedule a request"); }
                log.warn("SmartCA reconciliation will retry request [{}] ({})",id,ex.getClass().getSimpleName());
            }
        }
    }
}
