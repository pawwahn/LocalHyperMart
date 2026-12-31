ALTER TABLE beauty_orders
    ADD COLUMN IF NOT EXISTS wallet_applied_amount DECIMAL(12, 2) NOT NULL DEFAULT 0;

ALTER TABLE diagnostics_orders
    ADD COLUMN IF NOT EXISTS wallet_applied_amount DECIMAL(12, 2) NOT NULL DEFAULT 0;

ALTER TABLE laundry_orders
    ADD COLUMN IF NOT EXISTS wallet_applied_amount DECIMAL(12, 2) NOT NULL DEFAULT 0;