ALTER TABLE home_service_orders
    ADD COLUMN IF NOT EXISTS buyer_work_note VARCHAR(400);