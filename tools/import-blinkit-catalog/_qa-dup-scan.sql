-- Duplicate product scan on QA catalog. Read-only.
\pset pager off

SELECT 'master_items' AS k, count(*) FROM master_items
UNION ALL
SELECT 'categories', count(*) FROM categories
UNION ALL
SELECT 'vendor_listings', count(*) FROM vendor_listings
UNION ALL
SELECT 'master_item_images', count(*) FROM master_item_images;

SELECT 'dup_name_ci' AS kind, count(*) AS groups, coalesce(sum(cnt-1),0) AS extras
FROM (
  SELECT lower(trim(name)) AS n, count(*) AS cnt
  FROM master_items
  GROUP BY 1
  HAVING count(*) > 1
) s;

SELECT 'dup_name_unit' AS kind, count(*) AS groups, coalesce(sum(cnt-1),0) AS extras
FROM (
  SELECT lower(trim(name)) AS n, unit_id, count(*) AS cnt
  FROM master_items
  GROUP BY 1, 2
  HAVING count(*) > 1
) s;

SELECT 'dup_name_cat_unit' AS kind, count(*) AS groups, coalesce(sum(cnt-1),0) AS extras
FROM (
  SELECT lower(trim(name)) AS n, category_id, unit_id, count(*) AS cnt
  FROM master_items
  GROUP BY 1, 2, 3
  HAVING count(*) > 1
) s;

SELECT 'dup_barcode' AS kind, count(*) AS groups, coalesce(sum(cnt-1),0) AS extras
FROM (
  SELECT barcode, count(*) AS cnt
  FROM master_items
  WHERE barcode IS NOT NULL AND barcode <> ''
  GROUP BY 1
  HAVING count(*) > 1
) s;

SELECT 'dup_search_ext' AS kind, count(*) AS groups, coalesce(sum(cnt-1),0) AS extras
FROM (
  SELECT search_names, count(*) AS cnt
  FROM master_items
  WHERE search_names LIKE 'ext:%'
  GROUP BY 1
  HAVING count(*) > 1
) s;

SELECT lower(trim(name)) AS name, count(*) AS cnt
FROM master_items
GROUP BY 1
HAVING count(*) > 1
ORDER BY cnt DESC, name
LIMIT 40;

SELECT m.product_code, m.name, c.name AS category, u.code AS unit, m.barcode, m.status,
       (SELECT count(*) FROM vendor_listings vl WHERE vl.master_item_id = m.id) AS listings
FROM master_items m
JOIN categories c ON c.id = m.category_id
JOIN units u ON u.id = m.unit_id
WHERE lower(trim(m.name)) IN (
  SELECT lower(trim(name)) FROM master_items GROUP BY 1 HAVING count(*) > 1
)
ORDER BY lower(trim(m.name)), m.product_code
LIMIT 80;
