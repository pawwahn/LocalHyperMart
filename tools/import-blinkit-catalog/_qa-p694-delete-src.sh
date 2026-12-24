#!/bin/bash
set -euo pipefail
echo '--- deployed controller ---'
grep -n -A6 'removeListings' /opt/LocalHyperMart/services/catalog-service/src/main/java/com/hyperlocalmart/catalog/web/MasterItemController.java || true
echo '--- deployed delete method ---'
grep -n -A40 'public void deleteMasterItem' /opt/LocalHyperMart/services/catalog-service/src/main/java/com/hyperlocalmart/catalog/service/VendorListingService.java | head -n 50
echo '--- deployed admin deleteMasterItem ---'
grep -n -A8 'export async function deleteMasterItem' /opt/LocalHyperMart/web/super-admin/src/features/catalog/api/catalogApi.ts || true
echo '--- access-like catalog logs ---'
docker logs --since 40m hlm-qa-catalog-service-1 2>&1 | grep -E 'master-items/a690f797|removeListings' | tail -n 20
echo '--- nginx/web access ---'
docker logs --since 40m hlm-qa-web-1 2>&1 | grep -E 'master-items/a690f797' | tail -n 20
echo '--- gateway access ---'
docker logs --since 40m hlm-qa-api-gateway-1 2>&1 | grep -E 'master-items/a690f797' | tail -n 20
