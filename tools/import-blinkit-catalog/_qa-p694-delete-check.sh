#!/bin/bash
set -euo pipefail
USER=$(docker exec hlm-qa-postgres-1 printenv POSTGRES_USER)
echo '--- master ---'
docker exec hlm-qa-postgres-1 psql -U "$USER" -d hyperlocalmart_catalog -c "SELECT id, name, product_code, status FROM master_items WHERE product_code='P-100006694';"
echo '--- listings ---'
docker exec hlm-qa-postgres-1 psql -U "$USER" -d hyperlocalmart_catalog -c "SELECT vl.id, vl.active, vl.vendor_id FROM vendor_listings vl JOIN master_items mi ON mi.id = vl.master_item_id WHERE mi.product_code='P-100006694';"
echo '--- catalog delete logs ---'
docker logs --since 30m hlm-qa-catalog-service-1 2>&1 | grep -E 'DELETE|deleteMaster|CONFLICT|removeListings|P-100006694|a690f797|ERROR|Exception|constraint' | tail -n 80
echo '--- gateway logs ---'
docker logs --since 30m hlm-qa-api-gateway-1 2>&1 | grep -E 'master-items|DELETE|removeListings' | tail -n 40
