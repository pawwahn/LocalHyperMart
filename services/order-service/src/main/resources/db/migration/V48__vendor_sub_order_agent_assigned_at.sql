ALTER TABLE vendor_sub_orders
    ADD COLUMN IF NOT EXISTS vendor_agent_assigned_at TIMESTAMPTZ;