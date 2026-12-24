-- Two-level catalog: Category (parent) > Sub-category (leaf that holds items).
ALTER TABLE categories
    ADD COLUMN IF NOT EXISTS parent_id UUID REFERENCES categories (id);

CREATE INDEX IF NOT EXISTS idx_categories_parent ON categories (parent_id);

-- Imported leaves store the top category in description:
-- "External catalog import · Atta, Rice & Dal"
UPDATE categories child
SET parent_id = parent.id
FROM categories parent
WHERE child.parent_id IS NULL
  AND child.description LIKE 'External catalog import · %'
  AND lower(btrim(parent.name)) = lower(btrim(substring(child.description FROM 'External catalog import · (.*)')))
  AND lower(btrim(child.name)) <> lower(btrim(parent.name))
  AND parent.parent_id IS NULL
  AND child.id <> parent.id;
