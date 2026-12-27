# PolicyPilot — Full-Stack Insurance Policy Management & Operations Platform

PolicyPilot is a production-minded full-stack insurance operations platform built with **Node.js, Express, MongoDB/Mongoose, Worker Threads, PM2, React, TypeScript, Vite, Tailwind CSS, Recharts, and TanStack Query**.

It implements every mandatory assessment requirement — plus JWT authentication & RBAC, a Hybrid animated live SSE import progress tracker, live CPU monitoring charts, audit logging, CSV exports, policy expiry insights, advanced filtering, and Swagger/OpenAPI documentation.

---

## Architecture Overview

- **Backend (`backend/`)** — JavaScript (Node.js v22), Express 4, Mongoose 8, JWT + bcrypt RBAC, Worker Threads (`csv-parse` + SheetJS `xlsx`), Server-Sent Events (SSE), `luxon` timezone scheduler, PM2 process manager config, OpenAPI/Swagger UI at `/api/docs`.
- **Frontend (`frontend/`)** — TypeScript, React 18, Vite 6, Tailwind CSS, TanStack Query, React Router, Recharts, Lucide Icons.
- **Database (`MongoDB`)** — Six normalized entity collections (`agents`, `users`, `user_accounts`, `policy_categories`, `policy_carriers`, `policies`) plus six operational collections (`import_jobs`, `scheduled_jobs`, `messages`, `system_restarts`, `audit_logs`, `auth_users`).

### Documentation
- [Dataset Analysis & Column Mapping](docs/dataset-analysis.md)
- [System Architecture](docs/architecture.md)
- [MongoDB Database Schema](docs/database-schema.md)
- [API Documentation](docs/api-documentation.md)
- [Setup & Deployment Guide](docs/setup-guide.md)

---

## Mandatory Assessment Requirements Coverage

| Requirement | Implementation | Endpoint / File |
|---|---|---|
| **1.1 Six Separate Collections** | Normalized Mongoose schemas with `ObjectId` refs, unique lookup keys & compound indexes | `backend/src/models/` |
| **1.2 Excel/CSV Upload via Worker Threads** | Non-blocking Worker Thread with chunked `bulkWrite`, deduplication, validation error reporting & animated live SSE batch progress (`Inserted`, `Left to Insert`, `Duplicates`, `Failed`, `records/sec`, `ETA`) | `POST /api/import`, `POST /api/import/preview`, `GET /api/import/jobs/:id/progress` |
| **1.3 Policy Search by Username** | Normalized lowercase `email` as username identifier (documented since CSV has no `username` column); optional `searchBy=firstName` | `GET /api/policies/search?username=<email>` |
| **1.4 User-Wise Policy Aggregation** | 100% server-side MongoDB Aggregation Pipeline (`$lookup`, `$unwind`, `$group`, `$project`, `$sort`, `$facet`) | `GET /api/policies/aggregate/users` |
| **2.1 Real-Time CPU Monitoring & 70% Restart** | Continuous interval tick-delta calculation (`os.cpus()` & `process.cpuUsage()`), Mongo-hydrated 60s anti-loop cooldown, `SystemRestart` logging & PM2 auto-restart | `GET /api/system/health`, `/metrics`, `/metrics/stream`, `/restarts`, `backend/ecosystem.config.js` |
| **2.2 Scheduled Message Insertion** | Durable `scheduled_jobs` → atomic `findOneAndUpdate` claim → `messages` with unique sparse `scheduledJobId`, `Asia/Kolkata` default TZ, startup crash recovery, cancel & retry | `POST /api/messages/schedule`, `GET /api/messages/scheduled`, `GET /api/messages`, cancel & retry |

---

## Prerequisites

- **Node.js** `>= 20` (tested on `v22.13.1`)
- **MongoDB** `>= 6` running locally on `127.0.0.1:27017` (or a **MongoDB Atlas** `mongodb+srv://...` URI for cloud deployment)
- **npm** `>= 10`

> **Local vs. Online MongoDB:**
> - **Running locally / GitHub submission:** Local MongoDB (`mongodb://127.0.0.1:27017/policypilot`) is all you need.
> - **Deploying online (Render / Railway / Vercel):** Create a free **MongoDB Atlas M0** cluster and set `MONGODB_URI` in your host's environment variables. **Never commit `.env` or real database credentials to Git.**

---

## First-Time Setup

### 1. Backend Setup (`backend/`)
```powershell
cd backend
copy .env.example .env      # (Linux/macOS: cp .env.example .env)
npm install
```
Edit `backend/.env` and set:
- `MONGODB_URI` — your local MongoDB or MongoDB Atlas connection string
- `JWT_SECRET` — a strong random secret (minimum 32 characters)
- `SEED_ADMIN_EMAIL` / `SEED_ADMIN_PASSWORD` — Admin login account
- `SEED_OPERATOR_EMAIL` / `SEED_OPERATOR_PASSWORD` — Operator login account
- `CORS_ORIGIN` — allowed origins (default includes `http://localhost:5173`, `http://localhost:5174`, `http://127.0.0.1:5173`, `http://localhost:5000` for Swagger UI)
- `IMPORT_BATCH_SIZE` — default `250` (set to `100` for finer live batch progress updates during demos)

Then seed the **Admin** and **Operator** login accounts (stored in `auth_users`, kept separate from imported insurance customers):
```powershell
npm run seed:auth
```

### 2. Frontend Setup (`frontend/`)
```powershell
cd frontend
npm install
```

---

## How to Run the Application

Open **two terminals** (one for backend, one for frontend).

### Terminal 1 — Backend (`backend/`)

#### Option A — **Recommended (Enables Automatic Restart at ≥ 70% CPU)**
**Windows (PowerShell):**
```powershell
cd backend
$env:HOME = $env:USERPROFILE
.\node_modules\.bin\pm2-runtime.cmd start ecosystem.config.js
```
**Linux / macOS:**
```bash
cd backend
npx pm2-runtime start ecosystem.config.js
# or background daemon mode:
npm run start:pm2
```

#### Option B — Standalone Dev Mode (NO Automatic Restart)
```powershell
cd backend
npm start
```

> **Important distinction (`pm2Managed`):**
> A Node.js process cannot restart itself after exiting — **PM2 must supervise it**.
> - Under **`npm start`**: all features work normally, `pm2Managed` is **`false`**, and hitting ≥ 70% CPU logs `simulated_not_pm2_managed` **without restarting**.
> - Under **`pm2-runtime` / `npm run start:pm2`**: `pm2Managed` is **`true`**, and hitting ≥ 70% CPU logs `triggered`, exits (`code 1`), and **PM2 automatically restarts the server in ~2 seconds**.

### Terminal 2 — Frontend (`frontend/`)
```powershell
cd frontend
npm run dev
```

### Live URLs
| Service | URL |
|---|---|
| **Web Application** | http://localhost:5173 |
| **Backend API** | http://localhost:5000 |
| **Swagger / OpenAPI Docs** | http://localhost:5000/api/docs (raw JSON: `/api/docs.json`) |
| **Health Check (Public)** | http://localhost:5000/api/system/health |

Verify PM2 mode by opening http://localhost:5000/api/system/health and checking:
```json
{
  "status": "healthy",
  "database": { "connected": true, "name": "policypilot" },
  "cpuMonitor": { "enabled": true, "mode": "system", "threshold": 70, "pm2Managed": true },
  "scheduler": { "enabled": true, "defaultTimezone": "Asia/Kolkata" }
}
```

### Where to Access Swagger UI (`POST /api/auth/login` → Authorize)
1. Open http://localhost:5000/api/docs (or http://localhost:5173/api/docs/).
2. Expand **`POST /auth/login`** → **Try it out** → enter your seeded email/password → **Execute**.
3. Copy the returned `token`, click **Authorize** (top right), paste it, and test any protected endpoint directly in the browser.

---

## How to Test Every Assessment Requirement

### 1. Automated Unit & Integration Test Suite (~15–25s)
Runs against an isolated database (`policypilot_test`) that is dropped cleanly afterward so your main database is untouched:
```powershell
cd backend
npm test
```
Covers all **22 tests**: CSV/XLSX Worker Thread import & deduplication, invalid file/missing columns, partial failure reporting, username search (hit, zero-policy, missing), pure MongoDB aggregation, normalization/date/timezone utilities, CPU monitor threshold & cooldown, durable scheduled message recovery & duplicate prevention, CSV export RBAC, and Admin user management.

To run only the CPU monitor unit tests:
```powershell
cd backend
node --test tests/cpuMonitor.test.js
```

### 2. Controlled Live PM2 Auto-Restart Test (Task 2.1 — Safe 5% Threshold)
Do **not** deliberately overload your production server to 70%+. Test real PM2 auto-restart safely using a temporary isolated instance on port **`5055`**, database **`policypilot_cpu_verify`**, and **`CPU_THRESHOLD_PERCENT=5`**:

**Terminal 1 — Start isolated test instance under PM2:**
```powershell
cd backend
$env:HOME = $env:USERPROFILE
$env:PORT = "5055"
$env:MONGODB_URI = "mongodb://127.0.0.1:27017/policypilot_cpu_verify"
$env:CPU_THRESHOLD_PERCENT = "5"
$env:CPU_CHECK_INTERVAL_MS = "2000"
$env:CPU_RESTART_COOLDOWN_MS = "30000"
.\node_modules\.bin\pm2-runtime.cmd start src/server.js --name policypilot-cpu-verify
```

**Terminal 2 — Trigger a brief 2.5s single-core CPU burst & verify restart:**
```powershell
node -e "const end=Date.now()+2500; let x=0; while(Date.now()<end) x+=Math.sqrt(Math.random()); console.log('done', Math.round(x));"
Start-Sleep -Seconds 6
Invoke-RestMethod "http://localhost:5055/api/system/health" | ConvertTo-Json -Depth 4
```

**Expected proof in Terminal 1 logs:**
1. `"Triggering PM2 controlled restart due to CPU threshold"` (`cpuUsage >= 5`, `pmId: "0"`)
2. `PM2 log: App [policypilot-cpu-verify:0] exited with code [1]`
3. `PM2 log: App [policypilot-cpu-verify:0] starting` → **`online`**
4. New process reconnects to MongoDB, resumes CPU monitoring & scheduler, resets `uptimeSeconds` in `/api/system/health`, and logs `"CPU threshold breached during cooldown period"` (confirming the **MongoDB-hydrated cooldown prevents restart loops** across restarts).

Press `Ctrl+C` in Terminal 1 to stop the test instance, then optionally drop the test DB:
```powershell
cd backend
node -e "const m=require('./node_modules/mongoose'); m.connect('mongodb://127.0.0.1:27017/policypilot_cpu_verify').then(async()=>{await m.connection.dropDatabase(); await m.disconnect(); console.log('cleaned');})"
```
Restart your production backend with `ecosystem.config.js` so the threshold returns to **`70%`**.

### 3. Testing Scheduled Messages & Restart Recovery (Task 2.2)
1. Open http://localhost:5173/messages (or use `POST /api/messages/schedule`).
2. Schedule a message **2 minutes in the future** (`Asia/Kolkata`).
3. Confirm it appears immediately in **Scheduled Jobs Queue** as **`Pending`** and does **NOT** appear in **Inserted Messages** yet.
4. *(Optional recovery proof):* Press `Ctrl+C` on the backend and restart it before (or after) the scheduled minute passes.
5. Once due, confirm status changes to **`Completed`** and the message is inserted **exactly once** into the `messages` collection.

### 4. Testing CSV/XLSX Import & Live Progress (Task 1.2)
1. Sign in as **Admin** → open **Data Import** (`http://localhost:5173/import`).
2. Drag-and-drop your `.csv` / `.xlsx` / `.xls` file → inspect preview & column mapping (nothing is saved to MongoDB yet).
3. Click **Confirm & Start Worker Import** and watch the real-time SSE progress stepper, multi-segment bar (`Inserted`, `Duplicates`, `Failed`, `Left to Insert`), `File → Worker → MongoDB` flow diagram, `Live Batch Feed` (all batches scrollable), and 6-collection counters.
4. Re-upload the same file to verify idempotent duplicate prevention (`0` new policies inserted, all existing policies counted as duplicates skipped).

---

## Deploying Online (PM2 + Cloud Hosting)

- **VPS / Cloud VM (AWS EC2, DigitalOcean, Azure VM):** Run `pm2 start ecosystem.config.js`, `pm2 save`, and `pm2 startup`.
- **Render / Railway / Docker:** Set the backend **Start Command** to:
  ```bash
  npx pm2-runtime start ecosystem.config.js
  ```
  and set `CPU_MONITOR_MODE=process` on shared container hosts so CPU measurement tracks your Node.js process cleanly.
- Set `MONGODB_URI` to your **MongoDB Atlas** URL, `JWT_SECRET` to a strong secret, and `CORS_ORIGIN` to your live frontend domain.

---

## Troubleshooting

- **`Error: listen EADDRINUSE: address already in use :::5000`:** A backend instance is already running on port `5000`. Check http://localhost:5000/api/system/health or stop the existing terminal/process before starting another.
- **`PM2 error: Error: spawn wmic ENOENT` (Windows 11):** Harmless warning from PM2's internal `pidusage` helper (Microsoft removed `wmic` in newer Windows 11 builds). PolicyPilot's CPU monitor uses native Node.js `os.cpus()` and `process.cpuUsage()`, and PM2 automatic restarts work normally. Does not occur on Linux.
- **`TypeError [ERR_INVALID_ARG_TYPE]` with `pm2-runtime` on Windows:** Set `$env:HOME = $env:USERPROFILE` in PowerShell before running `pm2-runtime.cmd`.
- **`CORS policy denied origin`:** Add the frontend/Swagger origin (e.g., `http://localhost:5174`) to `CORS_ORIGIN` in `backend/.env` (comma-separated) and restart the backend.

---

> **Note on Email Deduplication:** The provided assessment CSV contains **1,198 rows** and **1,149 unique emails** (47 emails appear 2–3 times with different `firstname`/`account_name` values). Per the requirement not to insert duplicate users, `users` are deduplicated strictly by normalized lowercase `email` while each `Policy` preserves `originalApplicantName` and `originalAccountName`. See [docs/dataset-analysis.md](docs/dataset-analysis.md) for full details.
