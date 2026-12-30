ALTER TABLE hire_driver_security_deposit_refund_requests
    ADD COLUMN IF NOT EXISTS gross_collected_amount DECIMAL(12, 2),
    ADD COLUMN IF NOT EXISTS penalties_deducted_amount DECIMAL(12, 2),
    ADD COLUMN IF NOT EXISTS penalty_trip_count INT;