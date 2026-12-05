ALTER TABLE vendor_sub_orders
    ADD COLUMN IF NOT EXISTS bag_delivered_at TIMESTAMPTZ;