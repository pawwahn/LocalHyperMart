#!/usr/bin/env bash
set -euo pipefail
cd /opt/LocalHyperMart
set -a && source .env.qa && set +a
docker compose -f docker-compose.qa.yml exec -T postgres psql -U "$POSTGRES_USER" -d hyperlocalmart_delivery <<'SQL'
SELECT order_number, vendor_id, status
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