ALTER TABLE driver_hire_orders
    ADD COLUMN IF NOT EXISTS no_show_warning_sent_at TIMESTAMPTZ;