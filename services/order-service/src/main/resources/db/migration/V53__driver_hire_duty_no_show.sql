ALTER TABLE driver_hire_orders
    ADD COLUMN IF NOT EXISTS pre_trip_reminder_sent_at TIMESTAMPTZ,
    ADD COLUMN IF NOT EXISTS trip_start_nudge_sent_at TIMESTAMPTZ,
    ADD COLUMN IF NOT EXISTS driver_no_show_at TIMESTAMPTZ,
    ADD COLUMN IF NOT EXISTS no_show_penalty_amount NUMERIC(12, 2),
    ADD COLUMN IF NOT EXISTS no_show_penalty_deducted NUMERIC(12, 2);

ALTER TABLE driver_hire_invites
    ADD COLUMN IF NOT EXISTS no_show_terms_acknowledged_at TIMESTAMPTZ;