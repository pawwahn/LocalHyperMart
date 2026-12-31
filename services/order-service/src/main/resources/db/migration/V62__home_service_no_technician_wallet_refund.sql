ALTER TABLE home_service_orders
    ADD COLUMN IF NOT EXISTS no_technician_refund_to_wallet boolean NOT NULL DEFAULT false,
    ADD COLUMN IF NOT EXISTS search_exhausted boolean NOT NULL DEFAULT false,
    ADD COLUMN IF NOT EXISTS no_technician_refund_credited boolean NOT NULL DEFAULT false;