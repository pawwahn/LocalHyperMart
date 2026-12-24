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
    'https://qa.koyakart.com/api/v1/catalog/admin/listings?page=0&size=3',
    headers={'Authorization': 'Bearer ' + token},
)
with urllib.request.urlopen(req, timeout=30) as resp:
    body = json.load(resp)
items = ((body.get('data') or {}).get('items') or [])
for item in items:
    print(item.get('productCode'), item.get('itemName'), item.get('shopName'))
PY
