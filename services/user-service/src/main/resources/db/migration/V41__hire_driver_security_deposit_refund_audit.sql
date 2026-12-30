ALTER TABLE hire_driver_security_deposit_refund_requests
    ADD COLUMN IF NOT EXISTS created_by UUID,
    ADD COLUMN IF NOT EXISTS updated_by UUID;