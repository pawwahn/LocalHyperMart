CREATE INDEX IF NOT EXISTS idx_payment_webhook_logs_processed_received
    ON payment_webhook_logs (received_at)
    WHERE processed = TRUE;
