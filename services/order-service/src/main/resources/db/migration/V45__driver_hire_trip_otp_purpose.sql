ALTER TABLE driver_hire_trip_otps
    ADD COLUMN IF NOT EXISTS purpose VARCHAR(16) NOT NULL DEFAULT 'START';

CREATE INDEX IF NOT EXISTS idx_driver_hire_trip_otps_order_purpose
    ON driver_hire_trip_otps(order_id, purpose, created_at DESC);