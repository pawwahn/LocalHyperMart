CREATE TABLE IF NOT EXISTS driver_hire_order_ratings (
    id UUID PRIMARY KEY,
    order_id UUID NOT NULL UNIQUE,
    buyer_id UUID NOT NULL,
    driver_user_id UUID NOT NULL,
    town_id UUID NOT NULL,
    stars SMALLINT NOT NULL,
    comment VARCHAR(400),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS ix_driver_hire_rating_driver ON driver_hire_order_ratings (driver_user_id, created_at DESC);