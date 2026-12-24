#!/bin/bash
set -euo pipefail
USER=$(docker exec hlm-qa-postgres-1 printenv POSTGRES_USER)
echo '--- deleted master ---'
docker exec hlm-qa-postgres-1 psql -U "$USER" -d hyperlocalmart_catalog -c "SELECT id, product_code FROM master_items WHERE product_code IN ('P-100006694','P-100006679');"
echo '--- leftover listing ---'
docker exec hlm-qa-postgres-1 psql -U "$USER" -d hyperlocalmart_catalog -c "SELECT id FROM vendor_listings WHERE id='79588b21-705d-4377-942c-3b30377b7056';"
echo '--- leftover images ---'
docker exec hlm-qa-postgres-1 psql -U "$USER" -d hyperlocalmart_catalog -c "SELECT count(*) FROM master_item_images WHERE master_item_id='a690f797-5409-4a96-b1a3-ec8a700a7df0';"
