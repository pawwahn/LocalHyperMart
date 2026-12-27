ALTER TABLE driver_hire_orders
    ADD COLUMN IF NOT EXISTS search_latitude NUMERIC(9, 6);

ALTER TABLE driver_hire_orders
    ADD COLUMN IF NOT EXISTS search_longitude NUMERIC(9, 6);

ALTER TABLE driver_hire_orders
    ADD COLUMN IF NOT EXISTS search_radius_km NUMERIC(6, 2);