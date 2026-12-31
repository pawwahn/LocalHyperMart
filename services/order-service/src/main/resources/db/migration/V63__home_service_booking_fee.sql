ALTER TABLE home_service_orders
    ADD COLUMN IF NOT EXISTS booking_fee_amount NUMERIC(12, 2) NOT NULL DEFAULT 0;

COMMENT ON COLUMN home_service_orders.booking_fee_amount IS
    'Fixed town booking fee for repair categories (not InstaAssist booker %). Platform revenue at checkout.';