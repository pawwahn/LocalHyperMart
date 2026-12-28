ALTER TABLE platform_driver_hire_settings
    ADD COLUMN IF NOT EXISTS subscription_mode_enabled BOOLEAN NOT NULL DEFAULT FALSE;

COMMENT ON COLUMN platform_driver_hire_settings.subscription_mode_enabled IS
    'When true, hire drivers need paid monthly/yearly subscription to go online. When false, use accept top-up packs instead.';