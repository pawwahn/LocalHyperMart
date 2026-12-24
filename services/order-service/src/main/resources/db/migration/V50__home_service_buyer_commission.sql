ALTER TABLE home_service_orders
    ADD COLUMN IF NOT EXISTS buyer_commission_percent NUMERIC(5, 2) NOT NULL DEFAULT 0,
    ADD COLUMN IF NOT EXISTS buyer_commission_amount NUMERIC(12, 2) NOT NULL DEFAULT 0;
