package com.phongtro.backend.service;

import com.phongtro.backend.repository.SmartCaTransactionRepository;
import org.junit.jupiter.api.Test;
import java.time.Instant;
import java.util.List;
import static org.mockito.Mockito.*;
import static org.mockito.ArgumentMatchers.*;

class SmartCaReconciliationJobTest {
    SmartCaTransactionRepository repository=mock(SmartCaTransactionRepository.class);
    SmartCaService signing=mock(SmartCaService.class);
    SmartCaReconciliationJob job=new SmartCaReconciliationJob(repository,signing);
    @Test void aProviderFailureBacksOffWithoutBlockingTheNextRequest() {
        when(repository.findDueIds(any(),any(),any())).thenReturn(List.of("first","second"));
        doThrow(new IllegalStateException()).when(signing).refreshPendingSigning("first");
        Instant before=Instant.now(); job.refreshPending();
        verify(repository).reschedulePending(eq("first"),argThat(next->next.isAfter(before.plusSeconds(59))),any());
        verify(signing).refreshPendingSigning("second");
        verify(repository,never()).reschedulePending(eq("second"),any(),any());
        verify(signing,never()).initiateSigning(any(),any(),any());
        verify(signing,never()).confirmSigning(any(),any(),any());
    }
    @Test void aDatabaseFailureDoesNotTerminateTheScheduler() {
        when(repository.findDueIds(any(),any(),any())).thenThrow(new IllegalStateException());
        job.refreshPending(); verifyNoInteractions(signing);
    }
}
