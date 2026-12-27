ALTER TABLE hire_driver_profiles
    ADD COLUMN IF NOT EXISTS security_deposit_balance NUMERIC(12, 2) NOT NULL DEFAULT 0;

ALTER TABLE hire_driver_subscription_purchases
    ADD COLUMN IF NOT EXISTS subscription_amount NUMERIC(12, 2),
    ADD COLUMN IF NOT EXISTS security_deposit_amount NUMERIC(12, 2) NOT NULL DEFAULT 0;

CREATE TABLE IF NOT EXISTS hire_driver_security_ledger (
    id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id       UUID NOT NULL,
    profile_id    UUID NOT NULL,
    town_id       UUID NOT NULL,
    entry_type    VARCHAR(32) NOT NULL,
    amount        NUMERIC(12, 2) NOT NULL,
    balance_after NUMERIC(12, 2) NOT NULL,
    order_id      UUID,
    note          VARCHAR(500),
    created_at    TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_hire_driver_security_ledger_user
    ON hire_driver_security_ledger (user_id, created_at DESC);