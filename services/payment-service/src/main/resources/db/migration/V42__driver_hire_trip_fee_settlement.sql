ALTER TABLE driver_hire_per_ride_fees
    ADD COLUMN IF NOT EXISTS settlement_id UUID NULL;

CREATE INDEX IF NOT EXISTS idx_driver_hire_per_ride_fees_unbilled
    ON driver_hire_per_ride_fees (town_id, driver_user_id, recorded_at DESC)
    WHERE settlement_id IS NULL;