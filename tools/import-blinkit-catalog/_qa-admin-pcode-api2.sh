#!/bin/bash
set -euo pipefail
login_json=$(curl -s -X POST https://qa.koyakart.com/api/v1/auth/login \
  -H 'Content-Type: application/json' \
  -d '{"phone":"9876500900","password":"password"}')
python3 - <<'PY' "$login_json"
import json, sys, urllib.request
d = json.loads(sys.argv[1])
data = d.get('data') or {}
auth = data.get('auth') or data
token = auth.get('accessToken') if isinstance(auth, dict) else None
req = urllib.request.Request(
    'https://qa.koyakart.com/api/v1/catalog/master-items?page=0&size=1&q=P-100006679',
    headers={'Authorization': 'Bearer ' + token},
)
with urllib.request.urlopen(req, timeout=30) as resp:
    body = json.load(resp)
item = ((body.get('data') or {}).get('items') or [None])[0]
print(json.dumps({
    'productCode': None if not item else item.get('productCode'),
    'name': None if not item else item.get('name'),
    'masterItemId': None if not item else item.get('masterItemId'),
}, indent=2))
PY
echo '--- CatalogPage productCode ---'
docker exec hlm-qa-web-1 sh -c 'grep -o productCode /usr/share/nginx/html/admin/assets/CatalogPage-DT7T1sHE.js | wc -l'
