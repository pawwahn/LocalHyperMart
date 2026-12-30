CREATE TABLE IF NOT EXISTS hire_driver_security_deposit_refund_requests (
    id UUID PRIMARY KEY,
    user_id UUID NOT NULL,
    profile_id UUID NOT NULL,
    town_id UUID NOT NULL,
    requested_amount DECIMAL(12, 2) NOT NULL,
    payout_amount DECIMAL(12, 2),
    status VARCHAR(24) NOT NULL,
    driver_note VARCHAR(500),
    settlement_id UUID,
    requested_at TIMESTAMPTZ NOT NULL,
    paid_at TIMESTAMPTZ,
    cancelled_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS ix_hire_driver_sd_refund_status
    ON hire_driver_security_deposit_refund_requests (status, requested_at);

CREATE UNIQUE INDEX IF NOT EXISTS uq_hire_driver_sd_refund_open_user
    ON hire_driver_security_deposit_refund_requests (user_id)
    WHERE status = 'REQUESTED';

CREATE UNIQUE INDEX IF NOT EXISTS uq_hire_driver_security_ledger_refund_settlement
    ON hire_driver_security_ledger (order_id, entry_type)
    WHERE entry_type = 'REFUND_PAYOUT' AND order_id IS NOT NULL;