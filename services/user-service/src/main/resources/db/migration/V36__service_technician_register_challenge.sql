CREATE TABLE service_technician_register_challenges (
    id UUID PRIMARY KEY,
    phone VARCHAR(15) NOT NULL,
    expires_at TIMESTAMPTZ NOT NULL,
    used_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_service_technician_register_challenges_phone
    ON service_technician_register_challenges(phone, created_at DESC);