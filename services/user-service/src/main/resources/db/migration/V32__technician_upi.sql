ALTER TABLE service_technician_profiles
    ADD COLUMN IF NOT EXISTS upi_phone VARCHAR(10),
    ADD COLUMN IF NOT EXISTS upi_apps JSONB NOT NULL DEFAULT '[]'::jsonb;
