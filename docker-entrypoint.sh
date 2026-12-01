#!/usr/bin/env bash
# =============================================================================
# Sushi Platform - Unified API Entrypoint (Supervisor + Migration Runner)
# Modes:
#   migrate : Runs `prisma migrate deploy` + `seed-admin.js` and exits.
#   start   : Starts all 5 NestJS microservices and supervises their PIDs.
# =============================================================================
set -euo pipefail

MODE="${1:-start}"

if [[ "$MODE" == "migrate" ]]; then
  echo "[api-entrypoint] Running Prisma production migrations..."
  prisma migrate deploy
  echo "[api-entrypoint] Ensuring initial SUPER_ADMIN account & default config..."
  node prisma/seed-admin.js
  echo "[api-entrypoint] Database migration & bootstrap seed completed."
  exit 0
fi

PIDS=()

shutdown() {
  echo "[api-entrypoint] Caught termination signal, shutting down services..."
  for pid in "${PIDS[@]:-}"; do
    if kill -0 "$pid" 2>/dev/null; then
      kill -TERM "$pid" 2>/dev/null || true
    fi
  done
  wait || true
  exit 0
}
trap shutdown SIGTERM SIGINT

export IDENTITY_SERVICE_PORT="${IDENTITY_SERVICE_PORT:-3001}"
export CATALOG_SERVICE_PORT="${CATALOG_SERVICE_PORT:-3002}"
export INVENTORY_SERVICE_PORT="${INVENTORY_SERVICE_PORT:-3003}"
export ORDERING_SERVICE_PORT="${ORDERING_SERVICE_PORT:-3004}"
export API_GATEWAY_PORT="${API_GATEWAY_PORT:-3000}"

export IDENTITY_SERVICE_URL="${IDENTITY_SERVICE_URL:-http://127.0.0.1:${IDENTITY_SERVICE_PORT}}"
export CATALOG_SERVICE_URL="${CATALOG_SERVICE_URL:-http://127.0.0.1:${CATALOG_SERVICE_PORT}}"
export INVENTORY_SERVICE_URL="${INVENTORY_SERVICE_URL:-http://127.0.0.1:${INVENTORY_SERVICE_PORT}}"
export ORDERING_SERVICE_URL="${ORDERING_SERVICE_URL:-http://127.0.0.1:${ORDERING_SERVICE_PORT}}"

echo "[api-entrypoint] Starting downstream microservices..."
node dist/apps/identity-service/main.js &
PIDS+=("$!")

node dist/apps/catalog-service/main.js &
PIDS+=("$!")

node dist/apps/inventory-service/main.js &
PIDS+=("$!")

node dist/apps/ordering-service/main.js &
PIDS+=("$!")

sleep 2

echo "[api-entrypoint] Starting API Gateway on 0.0.0.0:${API_GATEWAY_PORT}..."
node dist/apps/api-gateway/main.js &
PIDS+=("$!")

# Exit immediately if ANY service crashes so Docker restarts the container cleanly
wait -n "${PIDS[@]}"
EXIT_CODE=$?
echo "[api-entrypoint] ERROR: One of the microservices exited unexpectedly (code ${EXIT_CODE}). Stopping remaining processes..."
for pid in "${PIDS[@]}"; do
  kill -TERM "$pid" 2>/dev/null || true
done
wait || true
exit "$EXIT_CODE"
