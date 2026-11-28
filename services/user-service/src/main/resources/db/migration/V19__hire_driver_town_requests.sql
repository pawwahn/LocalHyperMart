CREATE TABLE IF NOT EXISTS hire_driver_town_requests (
    id UUID PRIMARY KEY,
    requested_town_name VARCHAR(150) NOT NULL,
    phone VARCHAR(10) NOT NULL,
    display_name VARCHAR(150) NOT NULL,
    emergency_contact_name VARCHAR(150) NOT NULL,
    emergency_contact_phone VARCHAR(20) NOT NULL,
    aadhaar_number VARCHAR(12) NOT NULL,
    driving_license_number VARCHAR(32) NOT NULL,
    subscription_plan VARCHAR(20) NOT NULL,
    status VARCHAR(20) NOT NULL DEFAULT 'NEW',
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    created_by UUID NULL,
    updated_by UUID NULL
);

CREATE INDEX IF NOT EXISTS idx_hire_driver_town_requests_status_created
    ON hire_driver_town_requests (status, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_hire_driver_town_requests_phone
    ON hire_driver_town_requests (phone);