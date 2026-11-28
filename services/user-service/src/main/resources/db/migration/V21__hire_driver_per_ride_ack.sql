ALTER TABLE hire_driver_profiles
    ADD COLUMN IF NOT EXISTS per_ride_fee_acknowledged_at TIMESTAMPTZ,
    ADD COLUMN IF NOT EXISTS per_ride_fee_ack_plan VARCHAR(16);

ALTER TABLE hire_driver_subscription_purchases
    ADD COLUMN IF NOT EXISTS per_ride_fee_acknowledged_at TIMESTAMPTZ;