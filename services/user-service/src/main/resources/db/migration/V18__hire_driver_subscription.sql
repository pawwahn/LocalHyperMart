CREATE TABLE IF NOT EXISTS hire_driver_subscription_purchases (
    id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id             UUID NOT NULL,
    profile_id          UUID NOT NULL REFERENCES hire_driver_profiles(id),
    town_id             UUID NOT NULL,
    plan                VARCHAR(16) NOT NULL,
    amount              NUMERIC(12, 2) NOT NULL,
    status              VARCHAR(24) NOT NULL DEFAULT 'PENDING_PAYMENT',
    gateway_order_id    VARCHAR(128),
    payment_id          UUID,
    created_at          TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    paid_at             TIMESTAMPTZ
);

CREATE UNIQUE INDEX idx_hire_driver_sub_gateway_order
    ON hire_driver_subscription_purchases(gateway_order_id)
    WHERE gateway_order_id IS NOT NULL;

CREATE INDEX idx_hire_driver_sub_user ON hire_driver_subscription_purchases(user_id, created_at DESC);

CREATE UNIQUE INDEX idx_hire_driver_profiles_aadhaar ON hire_driver_profiles(aadhaar_number);