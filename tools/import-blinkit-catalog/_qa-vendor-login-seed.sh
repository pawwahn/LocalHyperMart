#!/bin/bash
set -euo pipefail
for phone in 9876500001 9876500002; do
  code=$(curl -s -o /tmp/vendor-login.json -w '%{http_code}' -X POST https://qa.koyakart.com/api/v1/auth/login \
    -H 'Content-Type: application/json' \
    -d "{\"phone\":\"$phone\",\"password\":\"password\"}")
  echo "phone=$phone http=$code"
  python3 - <<'PY'
import json
d=json.load(open('/tmp/vendor-login.json'))
print(' success', d.get('success'), 'message', d.get('message'), 'step', (d.get('data') or {}).get('step'))
PY
done
