package com.hyperlocalmart.payment.job;

import com.hyperlocalmart.payment.config.WebhookRetentionProperties;
import com.hyperlocalmart.payment.service.PaymentWebhookRetentionService;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;

import java.time.Instant;
import java.time.temporal.ChronoUnit;

@Slf4j
@Component
@RequiredArgsConstructor
public class PaymentWebhookRetentionJob {

    private final WebhookRetentionProperties properties;
    private final PaymentWebhookRetentionService retentionService;

    @Scheduled(fixedDelayString = "${hyperlocalmart.payment.webhook-retention.fixed-delay-ms:86400000}")
    public void deleteExpiredWebhookLogs() {
        int days = properties.getRetentionDays();
        if (days <= 0) {
            return;
        }
        Instant cutoff = Instant.now().minus(days, ChronoUnit.DAYS);
        int batchSize = properties.getBatchSize();
        int total = 0;
        int runs = Math.max(1, properties.getMaxBatchesPerRun());
        for (int i = 0; i < runs; i++) {
            int deleted = retentionService.deleteProcessedOlderThan(cutoff, batchSize);
            total += deleted;
            if (deleted < batchSize) {
                break;
            }
        }
        if (total > 0) {
            log.info("Deleted {} processed webhook log(s) older than {} days", total, days);
        }
    }
}
