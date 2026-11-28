ALTER TABLE hire_driver_blocked_dates
    ADD COLUMN IF NOT EXISTS block_source VARCHAR(16) NOT NULL DEFAULT 'MANUAL';

ALTER TABLE hire_driver_blocked_dates
    ADD COLUMN IF NOT EXISTS booking_order_id UUID;