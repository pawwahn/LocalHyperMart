#!/usr/bin/env bash
set -euo pipefail
cd /opt/LocalHyperMart
set -a && source .env.qa && set +a
VENDOR=2d1d03b5-691b-4f9d-9338-6377936ea90a
OIDS=$(docker compose -f docker-compose.qa.yml exec -T postgres psql -U "$POSTGRES_USER" -d hyperlocalmart_order -At -c \
  "SELECT id FROM orders WHERE order_number IN ('ADK/AP-011226-0001','ADK/AP-011226-0002');")
JSON="[\"$(echo "$OIDS" | tr '\n' ',' | sed 's/,$//' | sed 's/,/","/g')\"]"
URL="http://order-service:8086/api/v1/internal/orders/shop-rider-pay/by-orders?vendorId=${VENDOR}"
docker compose -f docker-compose.qa.yml exec -T payment-service wget -qO- \
  --header="Content-Type: application/json" \
  --header="X-Internal-Service-Secret: ${HLM_INTERNAL_SERVICE_SECRET}" \
  --post-data="$JSON" \
  "$URL"
echo