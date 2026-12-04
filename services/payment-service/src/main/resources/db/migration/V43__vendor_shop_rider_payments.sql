CREATE TABLE vendor_shop_rider_payments (
    id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    town_id         UUID NOT NULL,
    vendor_id       UUID NOT NULL,
    agent_id        UUID NOT NULL,
    order_id        UUID NOT NULL,
    order_number    VARCHAR(40),
    amount          NUMERIC(12, 2) NOT NULL,
    paid_at         TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    payment_method  VARCHAR(30),
    note            VARCHAR(500),
    created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    created_by      UUID,
    updated_by      UUID,
    CONSTRAINT uq_vendor_shop_rider_payment_order UNIQUE (vendor_id, order_id)
);

CREATE INDEX idx_vendor_shop_rider_payments_agent ON vendor_shop_rider_payments (agent_id, paid_at);
CREATE INDEX idx_vendor_shop_rider_payments_vendor ON vendor_shop_rider_payments (vendor_id, paid_at);