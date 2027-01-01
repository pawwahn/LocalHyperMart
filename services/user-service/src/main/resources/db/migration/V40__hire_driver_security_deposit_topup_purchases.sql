CREATE TABLE IF NOT EXISTS hire_driver_security_deposit_topup_purchases (
    id               UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id          UUID         NOT NULL,
    profile_id       UUID         NOT NULL,
    town_id          UUID         NOT NULL,
    amount           DECIMAL(12, 2) NOT NULL,
    status           VARCHAR(24)  NOT NULL,
    gateway_order_id VARCHAR(128),
    payment_id       UUID,
    created_at       TIMESTAMPTZ  NOT NULL,
    paid_at          TIMESTAMPTZ,
    deposit_terms_acknowledged_at TIMESTAMPTZ
);

CREATE UNIQUE INDEX IF NOT EXISTS ux_hire_driver_deposit_topup_gateway
    ON hire_driver_security_deposit_topup_purchases (gateway_order_id)
    WHERE gateway_order_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_hire_driver_deposit_topup_user
    ON hire_driver_security_deposit_topup_purchases (user_id, created_at DESC);