-- Repair: ensure 6h/12h columns exist (some envs may have missed V22).
DO $$
BEGIN
    ALTER TABLE hire_driver_profiles ADD COLUMN rate_per_6_hours NUMERIC(12, 2) NOT NULL DEFAULT 0;
EXCEPTION
    WHEN duplicate_column THEN NULL;
END $$;

DO $$
BEGIN
    ALTER TABLE hire_driver_profiles ADD COLUMN rate_per_12_hours NUMERIC(12, 2) NOT NULL DEFAULT 0;
EXCEPTION
    WHEN duplicate_column THEN NULL;
END $$;