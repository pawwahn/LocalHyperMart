ALTER TABLE platform_home_services_settings
    ADD COLUMN IF NOT EXISTS hub_technician_approval_enabled boolean NOT NULL DEFAULT false,
    ADD COLUMN IF NOT EXISTS invite_ring_minutes integer NOT NULL DEFAULT 2;

UPDATE platform_home_services_settings
SET invite_ring_minutes = 2
WHERE invite_ring_minutes IS NULL OR invite_ring_minutes < 1;
