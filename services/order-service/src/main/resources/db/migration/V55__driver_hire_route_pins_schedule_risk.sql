ALTER TABLE driver_hire_orders
    ADD COLUMN IF NOT EXISTS pickup_latitude NUMERIC(9, 6);

ALTER TABLE driver_hire_orders
    ADD COLUMN IF NOT EXISTS pickup_longitude NUMERIC(9, 6);

ALTER TABLE driver_hire_orders
    ADD COLUMN IF NOT EXISTS drop_latitude NUMERIC(9, 6);

ALTER TABLE driver_hire_orders
    ADD COLUMN IF NOT EXISTS drop_longitude NUMERIC(9, 6);

ALTER TABLE driver_hire_orders
    ADD COLUMN IF NOT EXISTS route_one_way_km NUMERIC(8, 2);

ALTER TABLE driver_hire_orders
    ADD COLUMN IF NOT EXISTS schedule_risk_warning BOOLEAN NOT NULL DEFAULT FALSE;

ALTER TABLE driver_hire_orders
    ADD COLUMN IF NOT EXISTS schedule_risk_message VARCHAR(500);