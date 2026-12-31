ALTER TABLE service_technician_profiles
    ADD COLUMN IF NOT EXISTS security_deposit_balance NUMERIC(12, 2) NOT NULL DEFAULT 0;

CREATE TABLE IF NOT EXISTS service_technician_security_ledger (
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

CREATE INDEX IF NOT EXISTS idx_st_security_ledger_user
    ON service_technician_security_ledger (user_id, created_at DESC);

CREATE UNIQUE INDEX IF NOT EXISTS uq_st_security_ledger_no_show_order
    ON service_technician_security_ledger (order_id, entry_type)
    WHERE entry_type = 'DEDUCT_NO_SHOW' AND order_id IS NOT NULL;

CREATE TABLE IF NOT EXISTS service_technician_security_deposit_refund_requests (
    id UUID PRIMARY KEY,
    user_id UUID NOT NULL,
    profile_id UUID NOT NULL,
    town_id UUID NOT NULL,
    requested_amount DECIMAL(12, 2) NOT NULL,
    gross_collected_amount DECIMAL(12, 2),
    penalties_deducted_amount DECIMAL(12, 2),
    penalty_trip_count INT,
    payout_amount DECIMAL(12, 2),
    status VARCHAR(24) NOT NULL,
    worker_note VARCHAR(500),
    settlement_id UUID,
    requested_at TIMESTAMPTZ NOT NULL,
    paid_at TIMESTAMPTZ,
    cancelled_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS ix_st_sd_refund_status
    ON service_technician_security_deposit_refund_requests (status, requested_at);

CREATE UNIQUE INDEX IF NOT EXISTS uq_st_sd_refund_open_user
    ON service_technician_security_deposit_refund_requests (user_id)
    WHERE status = 'REQUESTED';

CREATE UNIQUE INDEX IF NOT EXISTS uq_st_security_ledger_refund_settlement
    ON service_technician_security_ledger (order_id, entry_type)
    WHERE entry_type = 'REFUND_PAYOUT' AND order_id IS NOT NULL;