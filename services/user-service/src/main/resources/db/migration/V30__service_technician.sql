INSERT INTO roles (name, description) VALUES
    ('SERVICE_TECHNICIAN', 'Home services technician (AC, appliances, etc.)')
ON CONFLICT (name) DO NOTHING;

CREATE TABLE IF NOT EXISTS service_technician_profiles (
    id               UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id          UUID NOT NULL UNIQUE REFERENCES users(id),
    town_id          UUID NOT NULL,
    display_name     VARCHAR(150) NOT NULL,
    phone_snapshot   VARCHAR(20),
    aadhaar_number   VARCHAR(12),
    bank_account     VARCHAR(32),
    ifsc             VARCHAR(11),
    approval_status  VARCHAR(24) NOT NULL DEFAULT 'PENDING',
    rejection_reason VARCHAR(500),
    online_status    BOOLEAN NOT NULL DEFAULT FALSE,
    skills           JSONB NOT NULL DEFAULT '[]'::jsonb,
    created_at       TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at       TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    created_by       UUID,
    updated_by       UUID
);

CREATE INDEX idx_service_technician_profiles_town ON service_technician_profiles(town_id);
CREATE INDEX idx_service_technician_profiles_approval ON service_technician_profiles(approval_status);
CREATE INDEX idx_service_technician_profiles_online ON service_technician_profiles(town_id, online_status, approval_status);
CREATE INDEX idx_service_technician_profiles_skills ON service_technician_profiles USING gin (skills);