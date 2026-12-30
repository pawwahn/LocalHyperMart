CREATE TABLE IF NOT EXISTS home_service_order_ratings (
    id                      UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    order_id                UUID NOT NULL UNIQUE REFERENCES home_service_orders (id) ON DELETE CASCADE,
    buyer_id                UUID NOT NULL,
    technician_user_id      UUID NOT NULL,
    category_code           VARCHAR(40) NOT NULL,
    town_id                 UUID NOT NULL,
    stars                   SMALLINT NOT NULL,
    comment                 VARCHAR(400),
    created_at              TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_home_service_order_ratings_technician
    ON home_service_order_ratings (technician_user_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_home_service_order_ratings_category
    ON home_service_order_ratings (category_code, created_at DESC);