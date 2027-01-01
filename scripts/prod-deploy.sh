#!/usr/bin/env bash
set -euo pipefail
ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT"
ENV_FILE="${HLM_PROD_ENV_FILE:-.env.prod}"
COMPOSE_FILES="-f docker-compose.qa.yml"
[[ -f docker-compose.hostinger.yml ]] && COMPOSE_FILES="$COMPOSE_FILES -f docker-compose.hostinger.yml"
[[ -f "$ENV_FILE" ]] || { echo "Create $ENV_FILE from .env.prod.example" >&2; exit 1; }
BUILD=()
[[ "${1:-}" == "--build" ]] && BUILD=(--build)
docker compose $COMPOSE_FILES --env-file "$ENV_FILE" up -d "${BUILD[@]}"

READY_URL="${HLM_PROD_READY_URL:-http://127.0.0.1:8080/api/v1/platform/settings/public}"
READY_SECS="${HLM_PROD_READY_TIMEOUT_SECS:-180}"
echo "Waiting for login APIs (up to ${READY_SECS}s): ${READY_URL}"
deadline=$((SECONDS + READY_SECS))
while (( SECONDS < deadline )); do
  if curl -fsS -o /dev/null -H 'Accept: application/json' "$READY_URL" 2>/dev/null; then
    echo "Prod API ready."
    docker compose $COMPOSE_FILES --env-file "$ENV_FILE" ps
    exit 0
  fi
  sleep 3
done
echo "Timed out waiting for ${READY_URL}." >&2
docker compose $COMPOSE_FILES --env-file "$ENV_FILE" ps
exit 1
