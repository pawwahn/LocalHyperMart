CREATE TABLE IF NOT EXISTS buyer_wallet_load_requests (
    id UUID PRIMARY KEY,
    user_id UUID NOT NULL,
    town_id UUID NOT NULL,
    amount DECIMAL(12, 2) NOT NULL,
    status VARCHAR(24) NOT NULL,
    payment_id UUID,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    credited_at TIMESTAMPTZ
);

CREATE INDEX IF NOT EXISTS ix_wallet_load_user_status ON buyer_wallet_load_requests (user_id, status, created_at DESC);