CREATE TABLE home_service_day_seq (
    day         DATE PRIMARY KEY,
    next_val    INT NOT NULL DEFAULT 1
);

CREATE TABLE home_service_orders (
    id                          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    order_number                VARCHAR(24) NOT NULL UNIQUE,
    town_id                     UUID NOT NULL,
    buyer_id                    UUID NOT NULL,
    category_code               VARCHAR(40) NOT NULL,
    sub_job_code                VARCHAR(60) NOT NULL,
    sub_job_name                VARCHAR(150) NOT NULL,
    pricing_kind                VARCHAR(30) NOT NULL,
    skill_code                  VARCHAR(40) NOT NULL,
    status                      VARCHAR(40) NOT NULL,
    payment_method              VARCHAR(20) NOT NULL,
    payment_status              VARCHAR(20) NOT NULL,
    visit_or_fixed_amount       NUMERIC(12, 2) NOT NULL,
    labour_amount               NUMERIC(12, 2) NOT NULL DEFAULT 0,
    parts_amount                NUMERIC(12, 2) NOT NULL DEFAULT 0,
    platform_fee_amount         NUMERIC(12, 2) NOT NULL DEFAULT 0,
    cod_fee                     NUMERIC(12, 2) NOT NULL DEFAULT 0,
    amount_collected            NUMERIC(12, 2) NOT NULL DEFAULT 0,
    labour_commission_percent   NUMERIC(5, 2) NOT NULL DEFAULT 15,
    price_source                VARCHAR(20) NOT NULL DEFAULT 'APP_DEFAULT',
    address_id                  UUID NOT NULL,
    address_text                VARCHAR(500) NOT NULL,
    contact_name                VARCHAR(120),
    contact_phone               VARCHAR(15),
    slot_start                  TIMESTAMPTZ NOT NULL,
    slot_end                    TIMESTAMPTZ NOT NULL,
    questionnaire_json          JSONB,
    technician_user_id          UUID,
    technician_display_name     VARCHAR(150),
    booked_via                  VARCHAR(20) NOT NULL DEFAULT 'BUYER_APP',
    free_cancel_before_travel   BOOLEAN NOT NULL DEFAULT TRUE,
    warranty_days               INT NOT NULL DEFAULT 30,
    warranty_until              DATE,
    placed_at                   TIMESTAMPTZ NOT NULL,
    assigned_at                 TIMESTAMPTZ,
    en_route_at                 TIMESTAMPTZ,
    started_at                  TIMESTAMPTZ,
    completed_at                TIMESTAMPTZ,
    cancelled_at                TIMESTAMPTZ,
    cancel_reason               VARCHAR(500),
    created_at                  TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at                  TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    created_by                  UUID,
    updated_by                  UUID
);

CREATE INDEX idx_home_service_orders_buyer ON home_service_orders(buyer_id, town_id, placed_at DESC);
CREATE INDEX idx_home_service_orders_town_status ON home_service_orders(town_id, status, slot_start);
CREATE INDEX idx_home_service_orders_tech ON home_service_orders(technician_user_id, status);
CREATE INDEX idx_home_service_orders_searching ON home_service_orders(town_id, skill_code, status)
    WHERE status = 'SEARCHING';

CREATE TABLE home_service_order_events (
    id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    order_id        UUID NOT NULL REFERENCES home_service_orders(id) ON DELETE CASCADE,
    actor_user_id   UUID,
    actor_roles     VARCHAR(200),
    event_type      VARCHAR(60) NOT NULL,
    from_status     VARCHAR(40),
    to_status       VARCHAR(40),
    note            VARCHAR(500),
    created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_home_service_order_events_order ON home_service_order_events(order_id, created_at);

CREATE TABLE home_service_invites (
    id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    order_id            UUID NOT NULL REFERENCES home_service_orders(id) ON DELETE CASCADE,
    technician_user_id  UUID NOT NULL,
    invite_status       VARCHAR(20) NOT NULL DEFAULT 'PENDING',
    round_no            INT NOT NULL DEFAULT 1,
    invited_at          TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    responded_at        TIMESTAMPTZ,
    expires_at          TIMESTAMPTZ NOT NULL,
    UNIQUE (order_id, technician_user_id, round_no)
);

CREATE INDEX idx_home_service_invites_tech ON home_service_invites(technician_user_id, invite_status);

CREATE TABLE home_service_quote_lines (
    id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    order_id        UUID NOT NULL REFERENCES home_service_orders(id) ON DELETE CASCADE,
    line_type       VARCHAR(20) NOT NULL,
    code            VARCHAR(60),
    description     VARCHAR(300) NOT NULL,
    amount          NUMERIC(12, 2) NOT NULL,
    customer_supplied BOOLEAN NOT NULL DEFAULT FALSE,
    created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_home_service_quote_lines_order ON home_service_quote_lines(order_id);
