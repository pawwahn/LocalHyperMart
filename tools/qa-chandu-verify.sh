#!/usr/bin/env bash
set -euo pipefail
cd /opt/LocalHyperMart
set -a && source .env.qa && set +a
AGENT_ID=b87e4395-0edd-4002-876c-b47c66981b15
curl -sS -H "X-Internal-Service-Secret: ${HLM_INTERNAL_SERVICE_SECRET}" \
  "http://delivery-service:8080/api/v1/internal/agents/${AGENT_ID}/vendor-direct-completed?from=2026-12-01&to=2026-12-31" | head -c 800
echo ""
docker compose -f docker-compose.qa.yml exec -T postgres psql -U "$POSTGRES_USER" -d hyperlocalmart_delivery <<'SQL'
SELECT order_number, vendor_id IS NOT NULL AS has_vendor, status
FROM delivery_assignments da
JOIN delivery_agents ag ON ag.id = da.agent_id
WHERE ag.phone = '9849023114';
SQL
docker compose -f docker-compose.qa.yml exec -T postgres psql -U "$POSTGRES_USER" -d hyperlocalmart_order <<'SQL'
SELECT vso.sub_order_number, vso.status, vso.vendor_id, vso.shop_rider_pay_amount
FROM vendor_sub_orders vso
JOIN orders o ON o.id = vso.order_id
WHERE o.order_number LIKE 'ADK/AP-011226-%';
SQL