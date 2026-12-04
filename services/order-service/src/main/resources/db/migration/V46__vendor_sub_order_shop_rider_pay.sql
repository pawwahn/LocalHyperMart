ALTER TABLE vendor_sub_orders
    ADD COLUMN IF NOT EXISTS shop_rider_pay_amount NUMERIC(12, 2);