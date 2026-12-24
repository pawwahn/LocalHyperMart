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
print('login', d.get('success'), 'token', bool(token))
if not token:
    raise SystemExit(1)
req = urllib.request.Request(
    'https://qa.koyakart.com/api/v1/catalog/master-items?page=0&size=2&q=P-100029076',
    headers={'Authorization': 'Bearer ' + token},
)
with urllib.request.urlopen(req, timeout=30) as resp:
    body = json.load(resp)
items = ((body.get('data') or {}).get('items') or [])
print('search_count', len(items), 'total', (body.get('data') or {}).get('totalElements'))
for item in items:
    print(item.get('productCode'), item.get('name'), item.get('masterItemId'))
PY
