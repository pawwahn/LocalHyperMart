ALTER TABLE platform_driver_hire_settings
    ADD COLUMN IF NOT EXISTS route_avg_speed_kmh NUMERIC(6, 2) NOT NULL DEFAULT 65;

ALTER TABLE platform_driver_hire_settings
    ADD COLUMN IF NOT EXISTS route_feasibility_buffer_hours NUMERIC(6, 2) NOT NULL DEFAULT 3;

UPDATE platform_driver_hire_settings
SET route_avg_speed_kmh = 65,
    route_feasibility_buffer_hours = 3
WHERE route_avg_speed_kmh IS NULL OR route_feasibility_buffer_hours IS NULL;