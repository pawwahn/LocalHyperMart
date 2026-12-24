#!/bin/bash
set -euo pipefail
for i in 1 2 3 4 5 6 7 8 9 10 11 12 13 14 15; do
  if docker exec hlm-qa-catalog-service-1 wget -qO- http://127.0.0.1:8084/actuator/health | grep -q UP; then
    echo catalog_up
    break
  fi
  sleep 2
done
curl -s -o /dev/null -w 'shop:%{http_code}\n' 'https://qa.koyakart.com/api/v1/catalog/items?townId=d224beec-2e5b-4f53-96b2-ac2a7a658029&size=1'
curl -s -o /dev/null -w 'admin:%{http_code}\n' 'https://qa.koyakart.com/admin/'
docker ps --filter name=hlm-qa-catalog --format '{{.Names}} {{.Status}}'
docker ps --filter name=hlm-qa-web --format '{{.Names}} {{.Status}}'
