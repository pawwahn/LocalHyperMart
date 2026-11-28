CREATE TABLE IF NOT EXISTS platform_driver_hire_settings (
    id                          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    monthly_subscription_amount NUMERIC(12, 2) NOT NULL DEFAULT 0,
    yearly_subscription_amount  NUMERIC(12, 2) NOT NULL DEFAULT 0,
    per_ride_platform_fee       NUMERIC(12, 2) NOT NULL DEFAULT 0,
    updated_at                  TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_by                  UUID
);

INSERT INTO platform_driver_hire_settings (
    id,
    monthly_subscription_amount,
    yearly_subscription_amount,
    per_ride_platform_fee
) VALUES (
    gen_random_uuid(),
    299.00,
    2999.00,
    25.00
)
ON CONFLICT DO NOTHING;