ALTER TABLE hire_driver_profiles
    ADD COLUMN IF NOT EXISTS driving_license_valid_until DATE;

ALTER TABLE hire_driver_town_requests
    ADD COLUMN IF NOT EXISTS driving_license_valid_until DATE;