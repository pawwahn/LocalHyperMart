CREATE UNIQUE INDEX IF NOT EXISTS uq_hire_driver_security_ledger_no_show_order
    ON hire_driver_security_ledger (order_id, entry_type)
    WHERE entry_type = 'DEDUCT_NO_SHOW' AND order_id IS NOT NULL;