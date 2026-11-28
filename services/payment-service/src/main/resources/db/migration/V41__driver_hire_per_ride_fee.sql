CREATE TABLE IF NOT EXISTS driver_hire_per_ride_fees (
    id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    order_id        UUID NOT NULL UNIQUE,
    town_id         UUID NOT NULL,
    driver_user_id  UUID NOT NULL,
    order_number    VARCHAR(32) NOT NULL,
    amount          NUMERIC(12, 2) NOT NULL,
    recorded_at     TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_driver_hire_per_ride_fees_town ON driver_hire_per_ride_fees(town_id, recorded_at DESC);