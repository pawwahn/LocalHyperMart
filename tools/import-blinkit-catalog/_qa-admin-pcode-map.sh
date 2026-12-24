#!/bin/bash
set -euo pipefail
echo '--- admin catalog chunk ---'
docker exec hlm-qa-web-1 sh -c 'ls /usr/share/nginx/html/admin/assets/CatalogPage-*.js /usr/share/nginx/html/admin/assets/catalogApi-*.js'
echo '--- productCode in catalogApi ---'
docker exec hlm-qa-web-1 sh -c 'grep -o productCode /usr/share/nginx/html/admin/assets/catalogApi-*.js | wc -l'
echo '--- mapping snippet ---'
docker exec hlm-qa-web-1 sh -c 'grep -o ".\{30\}productCode.\{40\}" /usr/share/nginx/html/admin/assets/catalogApi-*.js | head'
echo '--- source mapping ---'
grep -n productCode /opt/LocalHyperMart/web/super-admin/src/features/catalog/api/catalogApi.ts
