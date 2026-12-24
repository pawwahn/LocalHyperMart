#!/bin/bash
set -euo pipefail
echo '--- source field ---'
grep -n productCode /opt/LocalHyperMart/services/catalog-service/src/main/java/com/hyperlocalmart/catalog/entity/MasterItem.java | head
grep -n productCode /opt/LocalHyperMart/services/catalog-service/src/main/java/com/hyperlocalmart/catalog/dto/response/MasterItemSummaryResponse.java | head
grep -n productCode /opt/LocalHyperMart/services/catalog-service/src/main/java/com/hyperlocalmart/catalog/service/VendorListingService.java | head
echo '--- api samples ---'
login_json=$(curl -s -X POST https://qa.koyakart.com/api/v1/auth/login \
  -H 'Content-Type: application/json' \
  -d '{"phone":"9876500900","password":"password"}')
python3 - <<'PY' "$login_json"
import json, sys, urllib.request
d = json.loads(sys.argv[1])
data = d.get('data') or {}
auth = data.get('auth') or data
token = auth.get('accessToken') if isinstance(auth, dict) else None
for q in ['P-100029076', 'Tomato', 'P-100006679']:
    req = urllib.request.Request(
        'https://qa.koyakart.com/api/v1/catalog/master-items?page=0&size=1&q=' + q,
        headers={'Authorization': 'Bearer ' + token},
    )
    with urllib.request.urlopen(req, timeout=30) as resp:
        body = json.load(resp)
    items = ((body.get('data') or {}).get('items') or [])
    item = items[0] if items else {}
    print(q, 'count', (body.get('data') or {}).get('totalElements'), 'code', item.get('productCode'), 'name', item.get('name'))
PY
echo '--- db ---'
docker exec hlm-qa-postgres-1 psql -U hyperlocalmart -d hyperlocalmart_catalog -c "SELECT product_code, name FROM master_items WHERE product_code IN ('P-100029076','P-100006679') OR name = 'Tomato' ORDER BY product_code LIMIT 5;"
echo '--- catalog log ---'
docker logs hlm-qa-catalog-service-1 --tail 30
