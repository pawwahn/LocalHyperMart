SELECT COUNT(*) AS masters,
       COUNT(product_code) AS codes,
       COUNT(DISTINCT product_code) AS distinct_codes
FROM master_items;

SELECT product_code, name
FROM master_items
WHERE name ILIKE '%Bamboo Diaper%'
ORDER BY product_code;
