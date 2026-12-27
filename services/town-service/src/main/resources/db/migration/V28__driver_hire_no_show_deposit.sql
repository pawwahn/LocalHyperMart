ALTER TABLE platform_driver_hire_settings
    ADD COLUMN IF NOT EXISTS security_deposit_amount NUMERIC(12, 2) NOT NULL DEFAULT 1000.00,
    ADD COLUMN IF NOT EXISTS no_show_penalty_amount NUMERIC(12, 2) NOT NULL DEFAULT 500.00,
    ADD COLUMN IF NOT EXISTS no_show_grace_minutes INT NOT NULL DEFAULT 90,
    ADD COLUMN IF NOT EXISTS duty_reminder_minutes_before INT NOT NULL DEFAULT 60;

UPDATE platform_driver_hire_settings
SET security_deposit_amount = 1000.00,
    no_show_penalty_amount = 500.00,
    no_show_grace_minutes = 90,
    duty_reminder_minutes_before = 60
WHERE security_deposit_amount IS NULL OR security_deposit_amount < 0;