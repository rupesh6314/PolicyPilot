# PolicyPilot — Setup, Operations & Deployment Guide

## Prerequisites
- **Node.js** `>= 20` (verified on `v22.13.1`)
- **MongoDB** `>= 6` running locally on `127.0.0.1:27017` (or MongoDB Atlas URI)
- **npm** `>= 10`

## Environment Configuration
Copy `backend/.env.example` to `backend/.env` and update:
- `MONGODB_URI` — MongoDB connection string
- `JWT_SECRET` — strong random secret (minimum 32 chars)
- `SEED_ADMIN_EMAIL` / `SEED_ADMIN_PASSWORD` — administrator credentials for `npm run seed:auth`
- `SEED_OPERATOR_EMAIL` / `SEED_OPERATOR_PASSWORD` — operator credentials for `npm run seed:auth`
- `CORS_ORIGIN` — frontend origin(s), comma-separated (e.g. `http://localhost:5173`)

### CPU Monitoring Settings (`Task 2.1`)
- `CPU_MONITOR_MODE=system` (`system` uses `os.cpus()` tick deltas; `process` uses `process.cpuUsage()` normalized by core count)
- `CPU_THRESHOLD_PERCENT=70`
- `CPU_CHECK_INTERVAL_MS=5000`
- `CPU_RESTART_COOLDOWN_MS=60000` (prevents restart loops)
- `CPU_CONSECUTIVE_BREACHES=1` (increase to `2` or `3` in noisy production hosts if desired)
- `CPU_AUTO_RESTART=true` (executes `process.exit(1)` **only** when managed by PM2; standalone mode logs `simulated_not_pm2_managed` honestly)

### Scheduler Settings (`Task 2.2`)
- `DEFAULT_TIMEZONE=Asia/Kolkata`
- `SCHEDULER_POLL_INTERVAL_MS=5000`
- `SCHEDULER_STALE_LOCK_MS=120000` (stale `Processing` jobs recovered on server restart)

## Running with PM2 (Production Restart Support)
PM2 is included locally in `backend/devDependencies`:
```bash
cd backend
npx pm2 start ecosystem.config.js
npx pm2 status
npx pm2 logs policypilot-api
npx pm2 stop policypilot-api
```

## Importing the Assessment Dataset
1. Log in as **Admin** in the frontend (`http://localhost:5173`).
2. Navigate to **Data Import**.
3. Drag and drop `data-sheet - Node js Assesment (2) (1).csv`.
4. Inspect the 28-column preview and auto-detected column mapping.
5. Click **Confirm & Start Worker Import** and watch real-time Worker Thread progress via SSE.
6. Re-uploading the same file verifies idempotent duplicate handling (`0` inserted, `1,198` duplicates skipped).

## Running Automated Tests
```bash
cd backend
npm test
```
Tests run against an isolated database (`policypilot_test`) that is dropped cleanly afterward so imported production data in `policypilot` is never affected.
