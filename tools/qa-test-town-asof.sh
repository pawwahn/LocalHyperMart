#!/usr/bin/env bash
set -euo pipefail
cd /opt/LocalHyperMart
set -a && source .env.qa && set +a
TOWN=$(docker compose -f docker-compose.qa.yml exec -T postgres psql -U "$POSTGRES_USER" -d hyperlocalmart_town -At -c \
  "SELECT id FROM towns WHERE name ILIKE 'ADDANKI' LIMIT 1;")
echo "town=$TOWN"
for ASOF in "2026-12-01T17:47:10.434853Z" "2026-12-05T07:00:00Z"; do
  echo "=== asOf=$ASOF ==="
  docker compose -f docker-compose.qa.yml exec -T order-service wget -qO- \
    --header="X-Internal-Service-Secret: ${HLM_INTERNAL_SERVICE_SECRET}" \
    "http://town-service:8082/api/v1/internal/towns/${TOWN}/vendor-agent-delivery-config?asOf=${ASOF}"
  echo
done