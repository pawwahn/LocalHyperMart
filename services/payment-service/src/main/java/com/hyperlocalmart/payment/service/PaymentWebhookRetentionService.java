package com.hyperlocalmart.payment.service;

import com.hyperlocalmart.payment.repository.PaymentWebhookLogRepository;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.Instant;

@Service
@RequiredArgsConstructor
public class PaymentWebhookRetentionService {

    private final PaymentWebhookLogRepository paymentWebhookLogRepository;

    @Transactional
    public int deleteProcessedOlderThan(Instant cutoff, int batchSize) {
        return paymentWebhookLogRepository.deleteProcessedBatch(cutoff, Math.max(1, batchSize));
    }
}
