ALTER TABLE delivery_agents
    ADD COLUMN IF NOT EXISTS login_without_phone_verification BOOLEAN NOT NULL DEFAULT FALSE;