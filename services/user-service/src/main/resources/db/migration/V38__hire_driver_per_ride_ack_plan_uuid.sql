-- Accept top-up ack stores catalog plan UUID (36 chars), not only MONTHLY/YEARLY.
ALTER TABLE hire_driver_profiles
    ALTER COLUMN per_ride_fee_ack_plan TYPE VARCHAR(64);