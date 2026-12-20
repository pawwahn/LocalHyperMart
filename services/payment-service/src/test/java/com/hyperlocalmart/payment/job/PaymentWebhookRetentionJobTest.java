package com.hyperlocalmart.payment.job;

import com.hyperlocalmart.payment.config.WebhookRetentionProperties;
import com.hyperlocalmart.payment.service.PaymentWebhookRetentionService;
import org.junit.jupiter.api.Test;

import java.time.Instant;

import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyInt;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.times;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

class PaymentWebhookRetentionJobTest {

    @Test
    void skipsCleanupWhenRetentionIsOff() {
        WebhookRetentionProperties properties = new WebhookRetentionProperties();
        properties.setRetentionDays(0);
        PaymentWebhookRetentionService service = mock(PaymentWebhookRetentionService.class);
        new PaymentWebhookRetentionJob(properties, service).deleteExpiredWebhookLogs();
        verify(service, never()).deleteProcessedOlderThan(any(Instant.class), anyInt());
    }

    @Test
    void deletesUntilAShortBatch() {
        WebhookRetentionProperties properties = new WebhookRetentionProperties();
        properties.setRetentionDays(21);
        properties.setBatchSize(100);
        properties.setMaxBatchesPerRun(5);
        PaymentWebhookRetentionService service = mock(PaymentWebhookRetentionService.class);
        when(service.deleteProcessedOlderThan(any(Instant.class), anyInt())).thenReturn(100, 40);
        new PaymentWebhookRetentionJob(properties, service).deleteExpiredWebhookLogs();
        verify(service, times(2)).deleteProcessedOlderThan(any(Instant.class), anyInt());
    }
}
