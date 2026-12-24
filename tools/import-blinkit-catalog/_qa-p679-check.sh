#!/bin/bash
set -euo pipefail
echo '--- db env ---'
docker exec hlm-qa-postgres-1 printenv POSTGRES_USER POSTGRES_DB
echo '--- db master ---'
USER=$(docker exec hlm-qa-postgres-1 printenv POSTGRES_USER)
docker exec hlm-qa-postgres-1 psql -U "$USER" -d hyperlocalmart_catalog -c "SELECT id, name, product_code FROM master_items WHERE product_code='P-100006679';"
echo '--- db listings ---'
docker exec hlm-qa-postgres-1 psql -U "$USER" -d hyperlocalmart_catalog -c "SELECT id, active FROM vendor_listings WHERE master_item_id='5bb15152-9a97-4ec4-b3d2-69bc6635b722';"
echo '--- admin bundle ---'
docker exec hlm-qa-web-1 sh -c "grep -l 'Delete item and listings' /usr/share/nginx/html/admin/assets/*.js"
docker exec hlm-qa-web-1 sh -c "grep -o 'Delete removes the item and those vendor listings' /usr/share/nginx/html/admin/assets/*.js | head"
