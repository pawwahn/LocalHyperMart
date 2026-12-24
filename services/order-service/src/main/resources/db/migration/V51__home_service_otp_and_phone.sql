ALTER TABLE home_service_orders
    ADD COLUMN IF NOT EXISTS technician_phone VARCHAR(15);

CREATE TABLE IF NOT EXISTS home_service_otps (
    id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    order_id        UUID NOT NULL REFERENCES home_service_orders(id) ON DELETE CASCADE,
    purpose         VARCHAR(16) NOT NULL,
    otp_hash        VARCHAR(64) NOT NULL,
    otp_code        VARCHAR(8) NOT NULL,
    attempts        INT NOT NULL DEFAULT 0,
    expires_at      TIMESTAMPTZ NOT NULL,
    verified_at     TIMESTAMPTZ,
    created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_home_service_otps_order
    ON home_service_otps(order_id, purpose, created_at DESC);
