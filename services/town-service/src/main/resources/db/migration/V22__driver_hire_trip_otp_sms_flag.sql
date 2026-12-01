ALTER TABLE platform_driver_hire_settings
    ADD COLUMN IF NOT EXISTS trip_otp_sms_enabled BOOLEAN NOT NULL DEFAULT FALSE;