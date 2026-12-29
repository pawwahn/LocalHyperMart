ALTER TABLE driver_hire_orders
    ADD COLUMN IF NOT EXISTS wallet_applied_amount NUMERIC(12, 2) NOT NULL DEFAULT 0;

COMMENT ON COLUMN driver_hire_orders.wallet_applied_amount IS
    'Buyer KoyaKart wallet applied toward platform booking fee (remainder paid online).';