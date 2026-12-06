#!/usr/bin/env bash
set -euo pipefail
ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT"
ENV_FILE="${HLM_QA_ENV_FILE:-.env.qa}"
COMPOSE_FILES="-f docker-compose.qa.yml"
[[ -f docker-compose.hostinger.yml ]] && COMPOSE_FILES="$COMPOSE_FILES -f docker-compose.hostinger.yml"
[[ -f "$ENV_FILE" ]] || { echo "Create $ENV_FILE from .env.qa.example" >&2; exit 1; }
BUILD=()
[[ "${1:-}" == "--build" ]] && BUILD=(--build)
docker compose $COMPOSE_FILES --env-file "$ENV_FILE" up -d "${BUILD[@]}"

QA_API_URL="${HLM_QA_READY_URL:-http://127.0.0.1:8080/api/v1/platform/settings/public}"
QA_READY_SECS="${HLM_QA_READY_TIMEOUT_SECS:-180}"
echo "Waiting for login APIs (up to ${QA_READY_SECS}s): ${QA_API_URL}"
deadline=$((SECONDS + QA_READY_SECS))
while (( SECONDS < deadline )); do
  if curl -fsS -o /dev/null -H 'Accept: application/json' "$QA_API_URL" 2>/dev/null; then
    echo "QA API ready."
    docker compose $COMPOSE_FILES --env-file "$ENV_FILE" ps
    exit 0
  fi
  sleep 3
done
echo "Timed out waiting for ${QA_API_URL} — containers are up but town-service/gateway may still be starting." >&2
echo "Retry portal login in a minute or check: docker compose logs api-gateway town-service user-service" >&2
docker compose $COMPOSE_FILES --env-file "$ENV_FILE" ps
exit 1