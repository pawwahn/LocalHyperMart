CREATE TABLE IF NOT EXISTS hire_driver_accept_recharge_purchases (
    id                      UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id                 UUID         NOT NULL,
    profile_id              UUID         NOT NULL,
    town_id                 UUID         NOT NULL,
    plan_id                 UUID         NOT NULL,
    plan_label              VARCHAR(64),
    pack_amount             DECIMAL(12, 2) NOT NULL,
    accept_credits          INT          NOT NULL,
    security_deposit_amount DECIMAL(12, 2) NOT NULL DEFAULT 0,
    amount                  DECIMAL(12, 2) NOT NULL,
    status                  VARCHAR(24)  NOT NULL,
    gateway_order_id        VARCHAR(128),
    payment_id              UUID,
    created_at              TIMESTAMPTZ  NOT NULL,
    paid_at                 TIMESTAMPTZ,
    per_ride_fee_acknowledged_at TIMESTAMPTZ
);

CREATE UNIQUE INDEX IF NOT EXISTS ux_hire_driver_accept_purchase_gateway
    ON hire_driver_accept_recharge_purchases (gateway_order_id)
    WHERE gateway_order_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_hire_driver_accept_purchase_user
    ON hire_driver_accept_recharge_purchases (user_id, created_at DESC);