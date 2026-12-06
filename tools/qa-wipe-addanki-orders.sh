#!/bin/bash
# QA only: wipe Addanki grocery/service orders and related delivery/payment/cart/history.
# Keeps town, hub, vendors, agents, catalog, users, wallets.
set -euo pipefail
source /opt/LocalHyperMart/.env.qa
TOWN='d224beec-2e5b-4f53-96b2-ac2a7a658029'
PSQL=(docker exec -i -e PGPASSWORD="$POSTGRES_PASSWORD" hlm-qa-postgres-1 psql -U "$POSTGRES_USER" -v ON_ERROR_STOP=1)

echo "Town check:"
"${PSQL[@]}" -d hyperlocalmart_town -c "SELECT id, name FROM towns WHERE id = '$TOWN';"

"${PSQL[@]}" -d hyperlocalmart_order -tA -c "
SELECT id FROM orders WHERE town_id = '$TOWN'
UNION SELECT id FROM laundry_orders WHERE town_id = '$TOWN'
UNION SELECT id FROM beauty_orders WHERE town_id = '$TOWN'
UNION SELECT id FROM diagnostics_orders WHERE town_id = '$TOWN'
UNION SELECT id FROM driver_hire_orders WHERE town_id = '$TOWN';
" > /tmp/addanki-order-ids.txt

IDS=$(tr '\n' ',' < /tmp/addanki-order-ids.txt | sed 's/,$//' | sed 's/,/','/g')
if [ -z "$(cat /tmp/addanki-order-ids.txt | tr -d '[:space:]')" ]; then
  IN_ORDERS="NULL"
else
  IN_ORDERS=$(awk '{printf "'\''%s'\'',", $0}' /tmp/addanki-order-ids.txt | sed 's/,$//')
fi
echo "Order ids: $IN_ORDERS"

echo "===== DELIVERY ====="
"${PSQL[@]}" -d hyperlocalmart_delivery <<SQL
BEGIN;
DELETE FROM delivery_events
 WHERE assignment_id IN (SELECT id FROM delivery_assignments WHERE town_id = '$TOWN');
DELETE FROM delivery_agent_alerts WHERE town_id = '$TOWN';
DELETE FROM delivery_otps WHERE order_id IN ($IN_ORDERS);
DELETE FROM delivery_assignments WHERE town_id = '$TOWN';
COMMIT;
SQL

echo "===== ORDER ====="
"${PSQL[@]}" -d hyperlocalmart_order <<SQL
BEGIN;
DELETE FROM order_claims WHERE order_id IN (SELECT id FROM orders WHERE town_id = '$TOWN');
DELETE FROM product_ratings WHERE order_id IN (SELECT id FROM orders WHERE town_id = '$TOWN');
DELETE FROM order_scratch_cards WHERE order_id IN (SELECT id FROM orders WHERE town_id = '$TOWN');
DELETE FROM delivery_agent_ratings WHERE town_id = '$TOWN';
DELETE FROM vendor_order_alerts WHERE order_id IN (SELECT id FROM orders WHERE town_id = '$TOWN');
DELETE FROM order_status_history WHERE order_id IN (SELECT id FROM orders WHERE town_id = '$TOWN');
DELETE FROM order_items WHERE vendor_sub_order_id IN (
  SELECT id FROM vendor_sub_orders WHERE order_id IN (SELECT id FROM orders WHERE town_id = '$TOWN'));
DELETE FROM vendor_sub_orders WHERE order_id IN (SELECT id FROM orders WHERE town_id = '$TOWN');
DELETE FROM orders WHERE town_id = '$TOWN';

DELETE FROM laundry_order_messages WHERE order_id IN (SELECT id FROM laundry_orders WHERE town_id = '$TOWN');
DELETE FROM laundry_order_events WHERE order_id IN (SELECT id FROM laundry_orders WHERE town_id = '$TOWN');
DELETE FROM laundry_order_lines WHERE order_id IN (SELECT id FROM laundry_orders WHERE town_id = '$TOWN');
DELETE FROM laundry_orders WHERE town_id = '$TOWN';

DELETE FROM beauty_order_ratings WHERE order_id IN (SELECT id FROM beauty_orders WHERE town_id = '$TOWN');
DELETE FROM beauty_order_events WHERE order_id IN (SELECT id FROM beauty_orders WHERE town_id = '$TOWN');
DELETE FROM beauty_orders WHERE town_id = '$TOWN';

DELETE FROM diagnostics_order_events WHERE order_id IN (SELECT id FROM diagnostics_orders WHERE town_id = '$TOWN');
DELETE FROM diagnostics_order_lines WHERE order_id IN (SELECT id FROM diagnostics_orders WHERE town_id = '$TOWN');
DELETE FROM diagnostics_orders WHERE town_id = '$TOWN';

DELETE FROM driver_hire_events WHERE order_id IN (SELECT id FROM driver_hire_orders WHERE town_id = '$TOWN');
DELETE FROM driver_hire_trip_otps WHERE order_id IN (SELECT id FROM driver_hire_orders WHERE town_id = '$TOWN');
DELETE FROM driver_hire_invites WHERE order_id IN (SELECT id FROM driver_hire_orders WHERE town_id = '$TOWN');
DELETE FROM driver_hire_orders WHERE town_id = '$TOWN';

DELETE FROM daily_order_sequences WHERE town_id = '$TOWN';
COMMIT;
SQL

echo "===== PAYMENT ====="
"${PSQL[@]}" -d hyperlocalmart_payment <<SQL
BEGIN;
DELETE FROM refunds WHERE order_id IN ($IN_ORDERS) OR payment_id IN (SELECT id FROM payments WHERE town_id = '$TOWN');
DELETE FROM payments WHERE town_id = '$TOWN';
DELETE FROM vendor_shop_rider_payments WHERE town_id = '$TOWN';
DELETE FROM vendor_settlement_adjustments WHERE town_id = '$TOWN';
DELETE FROM settlement_line_items WHERE settlement_id IN (SELECT id FROM settlements WHERE town_id = '$TOWN');
DELETE FROM settlements WHERE town_id = '$TOWN';
DELETE FROM driver_hire_per_ride_fees WHERE town_id = '$TOWN';
DELETE FROM wallet_transactions WHERE order_id IN ($IN_ORDERS);
DELETE FROM buyer_membership_ledger WHERE order_id IN ($IN_ORDERS);
DELETE FROM cod_agent_handover_allocations WHERE handover_line_id IN (
  SELECT l.id FROM cod_agent_handover_lines l
  JOIN cod_agent_handovers h ON h.id = l.handover_id WHERE h.town_id = '$TOWN');
DELETE FROM cod_agent_handover_lines WHERE handover_id IN (SELECT id FROM cod_agent_handovers WHERE town_id = '$TOWN');
DELETE FROM cod_agent_handovers WHERE town_id = '$TOWN';
DELETE FROM cod_close_day_allocations WHERE close_day_line_id IN (
  SELECT l.id FROM cod_close_day_line_items l
  JOIN cod_close_days d ON d.id = l.close_day_id WHERE d.town_id = '$TOWN');
DELETE FROM cod_close_day_line_items WHERE close_day_id IN (SELECT id FROM cod_close_days WHERE town_id = '$TOWN');
DELETE FROM cod_close_days WHERE town_id = '$TOWN';
UPDATE hub_payment_requests SET submission_id = NULL WHERE town_id = '$TOWN';
DELETE FROM hub_platform_payment_submission_lines WHERE submission_id IN (
  SELECT id FROM hub_platform_payment_submissions WHERE town_id = '$TOWN');
DELETE FROM cod_hub_platform_remittances WHERE town_id = '$TOWN';
DELETE FROM hub_platform_payment_submissions WHERE town_id = '$TOWN';
DELETE FROM hub_payment_request_cod_lines WHERE request_id IN (SELECT id FROM hub_payment_requests WHERE town_id = '$TOWN');
DELETE FROM hub_payment_requests WHERE town_id = '$TOWN';
COMMIT;
SQL

echo "===== CART + NOTIFICATIONS ====="
"${PSQL[@]}" -d hyperlocalmart_cart -c "DELETE FROM cart_items WHERE cart_id IN (SELECT id FROM carts WHERE town_id = '$TOWN'); DELETE FROM carts WHERE town_id = '$TOWN';"
"${PSQL[@]}" -d hyperlocalmart_notification -c "DELETE FROM notification_logs WHERE town_id = '$TOWN';"

echo "===== AFTER ====="
"${PSQL[@]}" -d hyperlocalmart_order -c "SELECT COUNT(*) leftover_orders FROM orders WHERE town_id = '$TOWN';"
"${PSQL[@]}" -d hyperlocalmart_delivery -c "SELECT COUNT(*) leftover_assignments FROM delivery_assignments WHERE town_id = '$TOWN';"
"${PSQL[@]}" -d hyperlocalmart_payment -c "SELECT COUNT(*) leftover_rider_pay FROM vendor_shop_rider_payments WHERE town_id = '$TOWN';"
"${PSQL[@]}" -d hyperlocalmart_cart -c "SELECT COUNT(*) leftover_carts FROM carts WHERE town_id = '$TOWN';"
echo DONE
