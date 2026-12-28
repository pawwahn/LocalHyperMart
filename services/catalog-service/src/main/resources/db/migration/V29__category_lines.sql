-- Top-level shop aisles: Category line > Category > Sub-category.
CREATE TABLE category_lines (
    id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    name          VARCHAR(100) NOT NULL,
    tagline       VARCHAR(200),
    sort_order    INT NOT NULL DEFAULT 0,
    accent_color  VARCHAR(20),
    icon_emoji    VARCHAR(16),
    status        VARCHAR(30) NOT NULL DEFAULT 'ACTIVE',
    created_at    TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at    TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    created_by    UUID,
    updated_by    UUID,
    CONSTRAINT uq_category_lines_name UNIQUE (name)
);

CREATE INDEX idx_category_lines_sort ON category_lines (sort_order, name);

ALTER TABLE categories
    ADD COLUMN IF NOT EXISTS category_line_id UUID REFERENCES category_lines (id);

CREATE INDEX IF NOT EXISTS idx_categories_category_line ON categories (category_line_id);

INSERT INTO category_lines (id, name, tagline, sort_order, accent_color, icon_emoji)
VALUES
    ('d1a00000-0001-4000-8000-000000000001'::uuid, 'Fresh items', 'Farm to your door', 10, '#009111', '🥬'),
    ('d1a00000-0002-4000-8000-000000000002'::uuid, 'Grocery & Kitchen', 'Pantry essentials', 20, '#C17A0A', '🌾'),
    ('d1a00000-0003-4000-8000-000000000003'::uuid, 'Snacks & drinks', 'Munchies & sips', 30, '#E85D04', '🥤'),
    ('d1a00000-0004-4000-8000-000000000004'::uuid, 'Beauty & Wellness', 'Care & wellness', 40, '#B83280', '✨'),
    ('d1a00000-0005-4000-8000-000000000005'::uuid, 'Household & Lifestyle', 'Home & more', 50, '#009111', '🏠')
ON CONFLICT (name) DO NOTHING;