#!/usr/bin/env bash
set -euo pipefail
cd /opt/LocalHyperMart
set -a && source .env.qa && set +a
AGENT=$(docker compose -f docker-compose.qa.yml exec -T postgres psql -U "$POSTGRES_USER" -d hyperlocalmart_delivery -At -c \
  "SELECT id FROM delivery_agents WHERE phone='9849023114' LIMIT 1;")
echo "agent=$AGENT"
for url in \
  "http://127.0.0.1:8088/actuator/health" \
  "http://127.0.0.1:8088/api/v1/internal/info" \
  "http://127.0.0.1:8088/api/v1/delivery/assignments" \
  "http://127.0.0.1:8088/api/v1/internal/agents/${AGENT}/vendor-direct-completed?from=2026-12-01&to=2026-12-05"
do
  echo "=== $url ==="
  docker compose -f docker-compose.qa.yml exec -T delivery-service wget -qSO- "$url" 2>&1 | head -8 || true
  echo
done