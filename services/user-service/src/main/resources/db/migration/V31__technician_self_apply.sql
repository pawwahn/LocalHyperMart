ALTER TABLE service_technician_profiles
    ADD COLUMN IF NOT EXISTS applied_via varchar(16) NOT NULL DEFAULT 'ADMIN',
    ADD COLUMN IF NOT EXISTS address_text varchar(500),
    ADD COLUMN IF NOT EXISTS last_moderated_by_role varchar(32);
