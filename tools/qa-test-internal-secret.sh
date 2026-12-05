#!/usr/bin/env bash
set -euo pipefail
cd /opt/LocalHyperMart
set -a && source .env.qa && set +a
IDS=$(docker compose -f docker-compose.qa.yml exec -T postgres psql -U "$POSTGRES_USER" -d hyperlocalmart_order -At -c \
  "SELECT vso.id FROM vendor_sub_orders vso JOIN orders o ON o.id=vso.order_id WHERE o.order_number IN ('ADK/AP-011226-0001','ADK/AP-011226-0002') AND vso.sub_order_number LIKE '%-1/%';")
JSON="[\"$(echo "$IDS" | tr '\n' ',' | sed 's/,$//' | sed 's/,/","/g')\"]"
echo "secret length=${#HLM_INTERNAL_SERVICE_SECRET}"
docker compose -f docker-compose.qa.yml exec -T order-service wget -qO- \
  --header="Content-Type: application/json" \
  --header="X-Internal-Service-Secret: ${HLM_INTERNAL_SERVICE_SECRET}" \
  --post-data="$JSON" \
  http://delivery-service:8088/api/v1/internal/vendor-sub-orders/vendor-direct-timings
echo