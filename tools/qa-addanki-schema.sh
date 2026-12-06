#!/bin/bash
set -eu
source /opt/LocalHyperMart/.env.qa
Q() {
  docker exec -e PGPASSWORD="$POSTGRES_PASSWORD" hlm-qa-postgres-1 \
    psql -U "$POSTGRES_USER" -d "$1" -c "$2"
}
echo "===== TOWN ====="
Q hyperlocalmart_town "SELECT id, name, status FROM towns WHERE name ILIKE '%addanki%' OR name ILIKE '%addnaki%';"
echo "===== ORDER COUNTS ====="
Q hyperlocalmart_order "SELECT COUNT(*) grocery FROM orders WHERE town_id = 'd224beec-2e5b-4f53-96b2-ac2a7a658029';"
Q hyperlocalmart_order "SELECT COUNT(*) laundry FROM laundry_orders WHERE town_id = 'd224beec-2e5b-4f53-96b2-ac2a7a658029';"
Q hyperlocalmart_order "SELECT COUNT(*) beauty FROM beauty_orders WHERE town_id = 'd224beec-2e5b-4f53-96b2-ac2a7a658029';"
Q hyperlocalmart_order "SELECT COUNT(*) diagnostics FROM diagnostics_orders WHERE town_id = 'd224beec-2e5b-4f53-96b2-ac2a7a658029';"
Q hyperlocalmart_order "SELECT COUNT(*) hire FROM driver_hire_orders WHERE town_id = 'd224beec-2e5b-4f53-96b2-ac2a7a658029';"
echo "===== PAYMENT COLS ====="
Q hyperlocalmart_payment "SELECT table_name, column_name FROM information_schema.columns WHERE column_name IN ('town_id','order_id','vendor_sub_order_id') ORDER BY 1,2;"
echo "===== ORDER FKS ====="
Q hyperlocalmart_order "SELECT conrelid::regclass AS tbl, pg_get_constraintdef(oid) FROM pg_constraint WHERE contype='f' AND connamespace='public'::regnamespace ORDER BY 1;"
echo "===== DELIVERY FKS ====="
Q hyperlocalmart_delivery "SELECT conrelid::regclass AS tbl, pg_get_constraintdef(oid) FROM pg_constraint WHERE contype='f' AND connamespace='public'::regnamespace ORDER BY 1;"
echo "===== PAYMENT FKS ====="
Q hyperlocalmart_payment "SELECT conrelid::regclass AS tbl, pg_get_constraintdef(oid) FROM pg_constraint WHERE contype='f' AND connamespace='public'::regnamespace ORDER BY 1;"
echo "===== CART COLS ====="
Q hyperlocalmart_cart "SELECT column_name FROM information_schema.columns WHERE table_name='carts';"
echo "===== NOTIF COLS ====="
Q hyperlocalmart_notification "SELECT column_name FROM information_schema.columns WHERE table_name='notification_logs';"
