ALTER TABLE platform_driver_hire_settings
    ADD COLUMN IF NOT EXISTS search_ring_km NUMERIC(6, 2) NOT NULL DEFAULT 5;

ALTER TABLE platform_driver_hire_settings
    ADD COLUMN IF NOT EXISTS search_max_radius_km NUMERIC(6, 2) NOT NULL DEFAULT 50;