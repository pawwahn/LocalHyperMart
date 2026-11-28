INSERT INTO roles (name, description) VALUES
    ('HIRE_DRIVER', 'Hire-a-driver service provider')
ON CONFLICT (name) DO NOTHING;

CREATE TABLE IF NOT EXISTS hire_driver_profiles (
    id                      UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id                 UUID NOT NULL UNIQUE REFERENCES users(id),
    town_id                 UUID NOT NULL,
    display_name            VARCHAR(150) NOT NULL,
    emergency_contact_name  VARCHAR(150) NOT NULL,
    emergency_contact_phone VARCHAR(20) NOT NULL,
    aadhaar_number          VARCHAR(12) NOT NULL,
    driving_license_number  VARCHAR(32) NOT NULL,
    aadhaar_media_id        UUID,
    driving_license_media_id UUID,
    subscription_plan       VARCHAR(16) NOT NULL DEFAULT 'MONTHLY',
    subscription_status     VARCHAR(24) NOT NULL DEFAULT 'PENDING_PAYMENT',
    subscription_valid_until TIMESTAMPTZ,
    approval_status         VARCHAR(24) NOT NULL DEFAULT 'PENDING',
    rejection_reason        VARCHAR(500),
    online_status           BOOLEAN NOT NULL DEFAULT FALSE,
    display_rating          NUMERIC(3, 2) NOT NULL DEFAULT 4.50,
    rate_per_day            NUMERIC(12, 2) NOT NULL DEFAULT 0,
    rate_per_hour           NUMERIC(12, 2) NOT NULL DEFAULT 0,
    rate_night_stay_per_day NUMERIC(12, 2) NOT NULL DEFAULT 0,
    service_charge          NUMERIC(12, 2) NOT NULL DEFAULT 0,
    experience_years        INT NOT NULL DEFAULT 0,
    experience_notes        VARCHAR(500),
  created_at              TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at              TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    created_by              UUID,
    updated_by              UUID
);

CREATE INDEX idx_hire_driver_profiles_town ON hire_driver_profiles(town_id);
CREATE INDEX idx_hire_driver_profiles_approval ON hire_driver_profiles(approval_status);
CREATE INDEX idx_hire_driver_profiles_online ON hire_driver_profiles(town_id, online_status, approval_status);

CREATE TABLE IF NOT EXISTS hire_driver_blocked_dates (
    id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    profile_id  UUID NOT NULL REFERENCES hire_driver_profiles(id) ON DELETE CASCADE,
    block_date  DATE NOT NULL,
    created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE (profile_id, block_date)
);

CREATE INDEX idx_hire_driver_blocked_dates_profile ON hire_driver_blocked_dates(profile_id, block_date);