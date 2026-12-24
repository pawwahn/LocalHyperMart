CREATE SEQUENCE master_item_product_code_seq
    START WITH 100000001
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;

ALTER TABLE master_items
    ADD COLUMN product_code VARCHAR(12);

WITH ordered AS (
    SELECT id, ROW_NUMBER() OVER (ORDER BY created_at, id) AS rn
    FROM master_items
)
UPDATE master_items m
SET product_code = 'P-' || LPAD((100000000 + ordered.rn)::text, 9, '0')
FROM ordered
WHERE m.id = ordered.id;

SELECT setval(
    'master_item_product_code_seq',
    COALESCE(
        (SELECT MAX(SUBSTRING(product_code FROM 3)::bigint) FROM master_items),
        100000000
    )
);

ALTER TABLE master_items
    ALTER COLUMN product_code SET NOT NULL;

ALTER TABLE master_items
    ALTER COLUMN product_code SET DEFAULT ('P-' || LPAD(nextval('master_item_product_code_seq')::text, 9, '0'));

CREATE UNIQUE INDEX ux_master_items_product_code
    ON master_items (product_code);
