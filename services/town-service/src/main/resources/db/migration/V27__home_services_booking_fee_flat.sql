ALTER TABLE platform_home_services_settings
    ADD COLUMN IF NOT EXISTS services_booking_fee_flat NUMERIC(12, 2) NOT NULL DEFAULT 0;

COMMENT ON COLUMN platform_home_services_settings.services_booking_fee_flat IS
    'Default fixed booking fee (₹) for non-InstaAssist home services; towns may override in operational config.';