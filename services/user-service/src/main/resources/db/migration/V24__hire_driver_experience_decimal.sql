ALTER TABLE hire_driver_profiles
    ALTER COLUMN experience_years TYPE NUMERIC(5, 2)
    USING experience_years::NUMERIC(5, 2);