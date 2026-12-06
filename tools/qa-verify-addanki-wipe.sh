#!/bin/bash
set -euo pipefail
source /opt/LocalHyperMart/.env.qa
TOWN='d224beec-2e5b-4f53-96b2-ac2a7a658029'
PSQL=(docker exec -i -e PGPASSWORD="$POSTGRES_PASSWORD" hlm-qa-postgres-1 psql -U "$POSTGRES_USER" -v ON_ERROR_STOP=1)

echo "===== ADDANKI LEFTOVERS (expect 0) ====="
"${PSQL[@]}" -d hyperlocalmart_order -c "
SELECT 'grocery' src, count(*) FROM orders WHERE town_id='$TOWN'
UNION ALL SELECT 'laundry', count(*) FROM laundry_orders WHERE town_id='$TOWN'
UNION ALL SELECT 'beauty', count(*) FROM beauty_orders WHERE town_id='$TOWN'
UNION ALL SELECT 'diag', count(*) FROM diagnostics_orders WHERE town_id='$TOWN'
UNION ALL SELECT 'hire', count(*) FROM driver_hire_orders WHERE town_id='$TOWN'
UNION ALL SELECT 'day_seq', count(*) FROM daily_order_sequences WHERE town_id='$TOWN';
"
"${PSQL[@]}" -d hyperlocalmart_delivery -c "SELECT count(*) AS addanki_assignments FROM delivery_assignments WHERE town_id='$TOWN';"
"${PSQL[@]}" -d hyperlocalmart_payment -c "
SELECT count(*) AS addanki_payments FROM payments WHERE town_id='$TOWN';
SELECT count(*) AS addanki_rider_pay FROM vendor_shop_rider_payments WHERE town_id='$TOWN';
"
"${PSQL[@]}" -d hyperlocalmart_cart -c "SELECT count(*) AS addanki_carts FROM carts WHERE town_id='$TOWN';"

echo "===== KEPT (town / hub / catalog / other towns) ====="
"${PSQL[@]}" -d hyperlocalmart_town -c "SELECT id, name FROM towns WHERE id='$TOWN';"
"${PSQL[@]}" -d hyperlocalmart_delivery -c "
SELECT id, name, status FROM delivery_hubs WHERE town_id='$TOWN';
SELECT count(*) AS hub_agent_links FROM agent_hub_links;
SELECT count(*) AS vendor_agent_links FROM agent_vendor_links;
"
"${PSQL[@]}" -d hyperlocalmart_vendor -c "SELECT count(*) AS vendors FROM vendors WHERE town_id='$TOWN';"
"${PSQL[@]}" -d hyperlocalmart_order -c "SELECT count(*) AS other_town_orders FROM orders WHERE town_id <> '$TOWN';"
"${PSQL[@]}" -d hyperlocalmart_payment -c "SELECT count(*) AS wallet_accounts FROM wallet_accounts;"
