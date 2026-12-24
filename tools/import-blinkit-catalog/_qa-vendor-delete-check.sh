#!/bin/bash
set -euo pipefail
for i in 1 2 3 4 5 6 7 8; do
  code=$(curl -s -o /tmp/shop.json -w '%{http_code}' 'https://qa.koyakart.com/api/v1/catalog/items?townId=d224beec-2e5b-4f53-96b2-ac2a7a658029&size=1')
  echo "try $i shop=$code"
  if [ "$code" = "200" ]; then
    break
  fi
  sleep 4
done
echo '--- vendor bundle ---'
docker exec hlm-qa-web-1 sh -c "grep -l 'from your shop only' /usr/share/nginx/html/vendor/assets/*.js"
echo '--- admin bundle ---'
docker exec hlm-qa-web-1 sh -c "grep -o 'The vendor must delete that listing first' /usr/share/nginx/html/admin/assets/*.js | head"
echo '--- p679 still present ---'
curl -s 'https://qa.koyakart.com/api/v1/catalog/master-items?q=P-100006679&size=1' | head -c 220
echo
