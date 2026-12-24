#!/bin/bash
set -euo pipefail
for i in 1 2 3 4 5 6 7 8 9 10 11 12; do
  code=$(curl -s -o /tmp/shop.json -w '%{http_code}' 'https://qa.koyakart.com/api/v1/catalog/items?townId=d224beec-2e5b-4f53-96b2-ac2a7a658029&size=1')
  echo "try $i shop=$code"
  if [ "$code" = "200" ]; then
    break
  fi
  sleep 5
done
echo '--- item ---'
curl -s 'https://qa.koyakart.com/api/v1/catalog/master-items?q=P-100006694&size=1' | head -c 400
echo
echo '--- deployed flush ---'
grep -n 'flush()' /opt/LocalHyperMart/services/catalog-service/src/main/java/com/hyperlocalmart/catalog/service/VendorListingService.java
