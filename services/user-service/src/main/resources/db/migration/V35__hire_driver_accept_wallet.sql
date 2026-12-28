CREATE TABLE IF NOT EXISTS hire_driver_accept_wallet (
    user_id    UUID PRIMARY KEY REFERENCES users (id) ON DELETE CASCADE,
    balance    INT NOT NULL DEFAULT 0 CHECK (balance >= 0),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

COMMENT ON TABLE hire_driver_accept_wallet IS 'Accept credits for driver hire; top-up purchases increase balance, each accept debits 1.';