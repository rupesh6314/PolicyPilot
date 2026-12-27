#!/bin/sh
set -e

mkdir -p /app/uploads

if [ "${SEED_ON_STARTUP:-true}" = "true" ]; then
  echo "[entrypoint] Seeding default auth accounts..."
  node src/scripts/seedAuth.js
fi

echo "[entrypoint] Starting PolicyPilot API under PM2..."
exec ./node_modules/.bin/pm2-runtime start ecosystem.config.js
