ALTER TABLE hire_driver_profiles
    ADD COLUMN IF NOT EXISTS rate_night_per_hour NUMERIC(12, 2) NOT NULL DEFAULT 0;