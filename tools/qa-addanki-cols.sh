#!/bin/bash
set -eu
source /opt/LocalHyperMart/.env.qa
Q() { docker exec -e PGPASSWORD="$POSTGRES_PASSWORD" hlm-qa-postgres-1 psql -U "$POSTGRES_USER" -d "$1" -c "$2"; }
Q hyperlocalmart_order "SELECT column_name FROM information_schema.columns WHERE table_name='daily_order_sequences';"
Q hyperlocalmart_delivery "SELECT column_name FROM information_schema.columns WHERE table_name IN ('delivery_otps','delivery_assignments','delivery_agent_alerts') ORDER BY table_name, ordinal_position;"
Q hyperlocalmart_payment "SELECT COUNT(*) settlements FROM settlements WHERE town_id='d224beec-2e5b-4f53-96b2-ac2a7a658029';"
Q hyperlocalmart_payment "SELECT COUNT(*) rider_pay FROM vendor_shop_rider_payments WHERE town_id='d224beec-2e5b-4f53-96b2-ac2a7a658029';"
Q hyperlocalmart_payment "SELECT COUNT(*) payments FROM payments WHERE town_id='d224beec-2e5b-4f53-96b2-ac2a7a658029';"
Q hyperlocalmart_cart "SELECT COUNT(*) carts FROM carts WHERE town_id='d224beec-2e5b-4f53-96b2-ac2a7a658029';"
Q hyperlocalmart_delivery "SELECT COUNT(*) assignments FROM delivery_assignments WHERE town_id='d224beec-2e5b-4f53-96b2-ac2a7a658029';"
Q hyperlocalmart_order "SELECT order_number, status FROM orders WHERE town_id='d224beec-2e5b-4f53-96b2-ac2a7a658029';"
