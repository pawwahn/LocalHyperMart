\pset pager off

-- How mixed are duplicate-name groups?
WITH g AS (
  SELECT lower(trim(name)) AS n,
         count(*) AS cnt,
         count(DISTINCT unit_id) AS units,
         count(DISTINCT category_id) AS cats,
         count(DISTINCT mrp) AS mrps,
         count(DISTINCT coalesce(barcode,'')) AS barcodes
  FROM master_items
  GROUP BY 1
  HAVING count(*) > 1
)
SELECT
  count(*) AS groups,
  count(*) FILTER (WHERE units = 1 AND cats = 1 AND mrps = 1) AS same_unit_cat_mrp,
  count(*) FILTER (WHERE units = 1 AND cats = 1 AND mrps > 1) AS same_unit_cat_diff_mrp,
  count(*) FILTER (WHERE units > 1) AS multi_unit,
  count(*) FILTER (WHERE cats > 1) AS multi_cat,
  sum(cnt-1) AS extras
FROM g;

-- Listings sitting on extras if we keep one per lower(name)
WITH ranked AS (
  SELECT id, lower(trim(name)) AS n,
         row_number() OVER (
           PARTITION BY lower(trim(name))
           ORDER BY
             (SELECT count(*) FROM vendor_listings vl WHERE vl.master_item_id = master_items.id) DESC,
             (SELECT count(*) FROM master_item_images i WHERE i.master_item_id = master_items.id) DESC,
             product_code
         ) AS rn
  FROM master_items
)
SELECT
  (SELECT count(*) FROM ranked WHERE rn > 1) AS extras,
  (SELECT count(*) FROM vendor_listings vl JOIN ranked r ON r.id = vl.master_item_id WHERE r.rn > 1) AS listings_on_extras,
  (SELECT count(*) FROM recipe_ingredients ri JOIN ranked r ON r.id = ri.master_item_id WHERE r.rn > 1) AS recipe_on_extras,
  (SELECT count(*) FROM food_menu_items f JOIN ranked r ON r.id = f.master_item_id WHERE r.rn > 1) AS food_on_extras;

-- Diaper sample
SELECT m.product_code, m.name, m.mrp, u.code AS unit, c.name AS category, m.barcode,
       left(coalesce(m.description,''), 80) AS description,
       (SELECT count(*) FROM vendor_listings vl WHERE vl.master_item_id = m.id) AS listings,
       (SELECT count(*) FROM master_item_images i WHERE i.master_item_id = m.id) AS images
FROM master_items m
JOIN units u ON u.id = m.unit_id
JOIN categories c ON c.id = m.category_id
WHERE lower(trim(m.name)) = 'little''s fluffy soft baby diaper'
ORDER BY m.mrp NULLS LAST, m.product_code;

-- Thums Up sample
SELECT m.product_code, m.name, m.mrp, u.code AS unit, m.barcode,
       left(coalesce(m.search_names,''), 80) AS search_names,
       (SELECT count(*) FROM vendor_listings vl WHERE vl.master_item_id = m.id) AS listings
FROM master_items m
JOIN units u ON u.id = m.unit_id
WHERE lower(trim(m.name)) = 'thums up cola soft drink'
ORDER BY m.mrp NULLS LAST, m.product_code;

-- Same name different MRP count
SELECT count(*) AS groups_with_diff_mrp
FROM (
  SELECT lower(trim(name))
  FROM master_items
  GROUP BY 1
  HAVING count(*) > 1 AND count(DISTINCT mrp) > 1
) s;

-- Seed vs imported: product codes below 100001000 are likely early seed/pilot
SELECT
  count(*) FILTER (WHERE product_code < 'P-100001000') AS early_codes,
  count(*) FILTER (WHERE product_code >= 'P-100001000') AS later_codes
FROM master_items;
