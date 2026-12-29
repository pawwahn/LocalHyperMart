ALTER TABLE home_service_orders
    ADD COLUMN IF NOT EXISTS wallet_applied_amount NUMERIC(12, 2) NOT NULL DEFAULT 0;

COMMENT ON COLUMN home_service_orders.wallet_applied_amount IS
    'Buyer KoyaKart wallet applied toward booking (remainder paid online).';