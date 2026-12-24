SELECT m.id, m.product_code, m.name
FROM master_items m
WHERE m.id = 'a690f797-5409-4a96-b1a3-ec8a700a7df0';

SELECT vl.id, vl.active, vl.vendor_id, m.product_code, m.name
FROM vendor_listings vl
JOIN master_items m ON m.id = vl.master_item_id
WHERE m.id = 'a690f797-5409-4a96-b1a3-ec8a700a7df0';
