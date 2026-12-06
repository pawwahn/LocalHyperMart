#!/bin/bash
set -eu
source /opt/LocalHyperMart/.env.qa
Q() {
  echo "===== $1 ====="
  docker exec -e PGPASSWORD="$POSTGRES_PASSWORD" hlm-qa-postgres-1 \
    psql -U "$POSTGRES_USER" -d "$1" -c "SELECT table_name FROM information_schema.tables WHERE table_schema='public' AND table_type='BASE TABLE' ORDER BY 1;"
}
Q hyperlocalmart_order
Q hyperlocalmart_delivery
Q hyperlocalmart_payment
Q hyperlocalmart_cart
Q hyperlocalmart_notification
Q hyperlocalmart_town
