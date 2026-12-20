package com.hyperlocalmart.payment.repository;

import com.hyperlocalmart.payment.entity.PaymentWebhookLog;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import java.time.Instant;
import java.util.List;
import java.util.UUID;

public interface PaymentWebhookLogRepository extends JpaRepository<PaymentWebhookLog, UUID> {

    List<PaymentWebhookLog> findTop50BySignatureValidTrueAndProcessedFalseAndReceivedAtBeforeOrderByReceivedAtAsc(
            Instant receivedAtBefore);

    /** Drops settled gateway payloads. Unprocessed rows stay so replay can still finish them. */
    @Modifying(clearAutomatically = true)
    @Query(value = """
            DELETE FROM payment_webhook_logs
            WHERE id IN (
                SELECT id FROM payment_webhook_logs
                WHERE processed = TRUE AND received_at < :cutoff
                ORDER BY received_at
                LIMIT :batchSize
            )
            """, nativeQuery = true)
    int deleteProcessedBatch(@Param("cutoff") Instant cutoff, @Param("batchSize") int batchSize);
}
