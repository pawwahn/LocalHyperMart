ALTER TABLE users ADD COLUMN IF NOT EXISTS phone_verified_at TIMESTAMPTZ;

UPDATE users SET phone_verified_at = NOW() WHERE phone_verified_at IS NULL;

CREATE TABLE login_challenges (
    id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id     UUID NOT NULL REFERENCES users(id),
    expires_at  TIMESTAMPTZ NOT NULL,
    used_at     TIMESTAMPTZ,
    created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_login_challenges_user ON login_challenges(user_id, created_at DESC);

CREATE TABLE phone_verification_otps (
    id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    phone               VARCHAR(15) NOT NULL,
    purpose             VARCHAR(24) NOT NULL,
    otp_hash            VARCHAR(255) NOT NULL,
    login_challenge_id  UUID REFERENCES login_challenges(id),
    expires_at          TIMESTAMPTZ NOT NULL,
    attempts            INT NOT NULL DEFAULT 0,
    used_at             TIMESTAMPTZ,
    created_at          TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_phone_otp_lookup ON phone_verification_otps(phone, purpose, created_at DESC);
CREATE INDEX idx_phone_otp_challenge ON phone_verification_otps(login_challenge_id);