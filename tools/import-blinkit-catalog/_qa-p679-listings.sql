SELECT m.product_code, m.name, vl.id AS listing_id, vl.active, vl.vendor_id
FROM master_items m
LEFT JOIN vendor_listings vl ON vl.master_item_id = m.id
WHERE m.product_code = 'P-100006679';
