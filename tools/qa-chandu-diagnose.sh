#!/usr/bin/env bash
set -euo pipefail
cd /opt/LocalHyperMart
set -a && source .env.qa && set +a
DC=(docker compose -f docker-compose.qa.yml)

"${DC[@]}" exec -T postgres psql -U "$POSTGRES_USER" -d hyperlocalmart_order <<'SQL'
SELECT vso.sub_order_number, o.order_number, vso.status,
       vso.vendor_agent_assigned_at AT TIME ZONE 'Asia/Kolkata' AS assigned_ist,
       vso.bag_delivered_at AT TIME ZONE 'Asia/Kolkata' AS delivered_ist,
       vso.shop_rider_pay_amount, vso.vendor_agent_delivery_at IS NOT NULL AS shop_agent,
       o.vendor_agent_delivery AS order_shop_agent, vso.vendor_id
FROM vendor_sub_orders vso
JOIN orders o ON o.id = vso.order_id
WHERE o.order_number LIKE 'ADK/AP-011226-%'
ORDER BY vso.sub_order_number;
SQL

"${DC[@]}" exec -T postgres psql -U "$POSTGRES_USER" -d hyperlocalmart_delivery <<'SQL'
SELECT da.order_number, da.sub_order_number, da.status, da.vendor_id,
       da.assigned_at AT TIME ZONE 'Asia/Kolkata' AS assigned_ist,
       da.completed_at AT TIME ZONE 'Asia/Kolkata' AS completed_ist
FROM delivery_assignments da
JOIN delivery_agents ag ON ag.id = da.agent_id
WHERE ag.phone = '9849023114' AND da.leg_type = 'VENDOR_DIRECT'
ORDER BY da.assigned_at;
SQL

"${DC[@]}" exec -T postgres psql -U "$POSTGRES_USER" -d hyperlocalmart_town <<'SQL'
SELECT t.name, tc.effective_from AT TIME ZONE 'Asia/Kolkata' AS from_ist,
       tc.effective_to AT TIME ZONE 'Asia/Kolkata' AS to_ist,
       tc.config_value->>'vendorAgentPayoutAmount' AS rider_pay
FROM town_config tc
JOIN towns t ON t.id = tc.town_id
WHERE tc.config_key = 'vendorAgentDelivery' AND t.name ILIKE '%addank%'
ORDER BY tc.effective_from;
SQL