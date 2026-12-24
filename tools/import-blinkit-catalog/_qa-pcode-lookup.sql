SELECT id, product_code, name, barcode
FROM master_items
WHERE product_code IN ('P-100006679', 'P-100006694')
   OR name ILIKE 'Allter Baby Diaper'
ORDER BY product_code;
