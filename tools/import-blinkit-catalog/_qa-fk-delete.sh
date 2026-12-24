#!/bin/bash
set -euo pipefail
USER=$(docker exec hlm-qa-postgres-1 printenv POSTGRES_USER)
echo '--- FKs referencing master_items ---'
docker exec hlm-qa-postgres-1 psql -U "$USER" -d hyperlocalmart_catalog -c "
SELECT conrelid::regclass AS table_name, conname, pg_get_constraintdef(oid)
FROM pg_constraint
WHERE confrelid = 'master_items'::regclass
ORDER BY 1, 2;"
echo '--- FKs referencing vendor_listings ---'
docker exec hlm-qa-postgres-1 psql -U "$USER" -d hyperlocalmart_catalog -c "
SELECT conrelid::regclass AS table_name, conname, pg_get_constraintdef(oid)
FROM pg_constraint
WHERE confrelid = 'vendor_listings'::regclass
ORDER BY 1, 2;"
echo '--- listing images for P-100006694 ---'
docker exec hlm-qa-postgres-1 psql -U "$USER" -d hyperlocalmart_catalog -c "
SELECT count(*) FROM vendor_listing_images WHERE listing_id='79588b21-705d-4377-942c-3b30377b7056';"
echo '--- master images ---'
docker exec hlm-qa-postgres-1 psql -U "$USER" -d hyperlocalmart_catalog -c "
SELECT count(*) FROM master_item_images WHERE master_item_id='a690f797-5409-4a96-b1a3-ec8a700a7df0';"
echo '--- food menu refs ---'
docker exec hlm-qa-postgres-1 psql -U "$USER" -d hyperlocalmart_catalog -c "
SELECT count(*) FROM food_menu_items WHERE master_item_id='a690f797-5409-4a96-b1a3-ec8a700a7df0' OR vendor_listing_id='79588b21-705d-4377-942c-3b30377b7056';"
echo '--- recipe refs ---'
docker exec hlm-qa-postgres-1 psql -U "$USER" -d hyperlocalmart_catalog -c "
SELECT count(*) FROM recipe_ingredients WHERE master_item_id='a690f797-5409-4a96-b1a3-ec8a700a7df0';"
