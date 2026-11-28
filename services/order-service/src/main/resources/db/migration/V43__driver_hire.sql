CREATE TABLE IF NOT EXISTS driver_hire_day_seq (
    day      DATE PRIMARY KEY,
    last_no  INT NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS driver_hire_orders (
    id                      UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    order_number            VARCHAR(24) NOT NULL UNIQUE,
    town_id                 UUID NOT NULL,
    buyer_id                UUID NOT NULL,
    buyer_phone             VARCHAR(20) NOT NULL,
    status                  VARCHAR(40) NOT NULL,
    payment_status          VARCHAR(24) NOT NULL,
    platform_fee_amount     NUMERIC(12, 2) NOT NULL DEFAULT 0,
    assigned_driver_user_id UUID,
    pickup_text             VARCHAR(500) NOT NULL,
    drop_text               VARCHAR(500) NOT NULL,
    trip_start_at           TIMESTAMPTZ NOT NULL,
    trip_end_at             TIMESTAMPTZ,
    return_at               TIMESTAMPTZ,
    acceptance_round        INT NOT NULL DEFAULT 0,
    acceptance_round_limit  INT NOT NULL DEFAULT 5,
    acceptance_deadline_at  TIMESTAMPTZ,
    acceptance_exhausted    BOOLEAN NOT NULL DEFAULT FALSE,
  refund_credited         BOOLEAN NOT NULL DEFAULT FALSE,
    placed_at               TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    trip_started_at         TIMESTAMPTZ,
    completed_at            TIMESTAMPTZ,
    created_at              TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at              TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    created_by              UUID,
    updated_by              UUID
);

CREATE INDEX idx_driver_hire_orders_buyer ON driver_hire_orders(buyer_id, town_id);
CREATE INDEX idx_driver_hire_orders_status ON driver_hire_orders(town_id, status);
CREATE INDEX idx_driver_hire_orders_assigned ON driver_hire_orders(assigned_driver_user_id, status);

CREATE TABLE IF NOT EXISTS driver_hire_invites (
    id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    order_id        UUID NOT NULL REFERENCES driver_hire_orders(id) ON DELETE CASCADE,
    driver_user_id  UUID NOT NULL,
    round_no        INT NOT NULL,
    invite_status   VARCHAR(24) NOT NULL DEFAULT 'PENDING',
    responded_at    TIMESTAMPTZ,
    created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE (order_id, driver_user_id, round_no)
);

CREATE INDEX idx_driver_hire_invites_driver ON driver_hire_invites(driver_user_id, invite_status);
CREATE INDEX idx_driver_hire_invites_order ON driver_hire_invites(order_id, round_no);

CREATE TABLE IF NOT EXISTS driver_hire_trip_otps (
    id           UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    order_id     UUID NOT NULL REFERENCES driver_hire_orders(id) ON DELETE CASCADE,
    otp_hash     VARCHAR(64) NOT NULL,
    attempts     INT NOT NULL DEFAULT 0,
    expires_at   TIMESTAMPTZ NOT NULL,
    verified_at  TIMESTAMPTZ,
    created_at   TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_driver_hire_trip_otps_order ON driver_hire_trip_otps(order_id, created_at DESC);

CREATE TABLE IF NOT EXISTS driver_hire_events (
    id           UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    order_id     UUID NOT NULL REFERENCES driver_hire_orders(id) ON DELETE CASCADE,
    actor_id     UUID,
    actor_role   VARCHAR(32),
    action       VARCHAR(40) NOT NULL,
    from_status  VARCHAR(40),
    to_status    VARCHAR(40),
    note         VARCHAR(500),
    created_at   TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_driver_hire_events_order ON driver_hire_events(order_id, created_at);