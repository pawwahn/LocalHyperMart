ALTER TABLE delivery_assignments
    ADD COLUMN IF NOT EXISTS vendor_id UUID,
    ADD COLUMN IF NOT EXISTS source_shop_phone VARCHAR(20);

CREATE INDEX IF NOT EXISTS idx_delivery_assignments_vendor_agent
    ON delivery_assignments (vendor_id, agent_id, leg_type, status);