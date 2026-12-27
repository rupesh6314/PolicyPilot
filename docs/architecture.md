# PolicyPilot — System Architecture

## 1. High-Level Architecture

```mermaid
flowchart LR
    UI["React + TypeScript + Vite Frontend\n(Tailwind, shadcn/ui, Recharts, TanStack Query)"]
    API["Express.js REST API\n(Node.js v22, JWT + RBAC)"]
    SSE["Server-Sent Events (SSE)\nLive Import Progress & CPU Metrics"]
    WORKER["Node.js Worker Thread Pool\n(CSV/XLSX parsing, validation, normalization)"]
    CPU["CPU Monitor Service\n(os/process delta polling, 70% threshold, cooldown)"]
    PM2["PM2 Process Manager\n(controlled restart & recovery)"]
    SCHED["Durable Scheduler Service\n(Mongo atomic claim + startup recovery)"]
    DB[("MongoDB\n127.0.0.1:27017")]

    UI -->|HTTPS / REST + JWT| API
    UI <-->|EventSource SSE| SSE
    API --> DB
    API -->|spawn| WORKER
    WORKER -->|bulkWrite / upsert| DB
    WORKER -->|progress events| SSE
    CPU -->|metrics stream| SSE
    CPU -->|restart log| DB
    CPU -->|threshold >= 70%| PM2
    PM2 -->|graceful restart| API
    SCHED -->|poll & atomic claim| DB
    SCHED -->|insert due message| DB
```

---

## 2. Core Engineering Decisions

### 2.1 Large-File Import via Node.js Worker Threads (`POST /api/import`)
- **Non-blocking main event loop:** `POST /api/import` validates the uploaded file (`.xlsx`, `.xls`, `.csv`, max 25 MB), creates an `ImportJob` document with status `Pending`, immediately responds `202 Accepted` with `jobId` and SSE stream URL, and spawns `src/workers/importWorker.js`.
- **Two-step UX support:** In addition to direct `POST /api/import`, we expose `POST /api/import/preview` (parses headers + first 20 rows + auto-detected column mapping without writing to the database) so the frontend delivers the full workflow:
  `File Selection → File Validation → Preview → Column Mapping → Confirmation → Background Processing → Live SSE Progress → Import Summary`.
- **Efficient bulk MongoDB writes:** Inside the worker thread, records are processed in chunks (default `250` rows):
  1. Deduplicate and upsert reference entities (`Agent`, `PolicyCategory`, `PolicyCarrier`, `UserAccount`, `User`) via `bulkWrite` with `upsert: true`.
  2. Resolve ObjectId references from an in-memory map per chunk (plus lookup of newly upserted IDs).
  3. Upsert/insert `Policy` records using `policyNumber` uniqueness so re-imports are safe and duplicates are accurately counted.
- **Real progress updates (no fake timers):** The worker posts structured progress messages (`totalRows`, `processedRows`, `successfulRows`, `failedRows`, `duplicateRows`, `status`, `errors`) back to the parent thread via `parentPort.postMessage`, which updates `ImportJob` in MongoDB and broadcasts via an in-process `EventEmitter` to active SSE clients (`GET /api/import/jobs/:id/progress`).
- **Configurable column mapping:** Accepts an optional JSON `columnMapping` field mapping uploaded column headers to database fields, defaulting to the standard assessment CSV mapping.

### 2.2 Policy Search & MongoDB Aggregation
- **Search (`GET /api/policies/search?username=<email>`):**
  - Uses case-insensitive normalized `email` as the primary `username` lookup (documented because the CSV lacks a `username` column).
  - Also supports optional `searchBy=firstName` or `q` for general lookup while keeping `username` lookup unambiguous.
  - Populates `policyCategoryId`, `companyId`, `accountId`, and `agentId`.
  - Handles user-not-found (`404` or structured `{ success: true, user: null, policies: [] }` — we return `404` with `{ success: false, message: "User not found", user: null, policies: [] }` cleanly documented) and user-with-no-policies (`200` with empty `policies: []`).
- **User-wise Aggregation (`GET /api/policies/aggregate/users`):**
  - Executed **100% inside MongoDB** using `$lookup`, `$unwind`, `$group`, `$project`, `$sort`, plus `$facet` for pagination and total count.
  - Starts from `users` collection so users *with zero policies* are still represented accurately (`$lookup` with `preserveNullAndEmptyArrays: true`).
  - Zero in-memory JS grouping.

### 2.3 Real-Time CPU Monitoring & Controlled Restart (Task 2.1)
- **Metric distinction (explicitly documented & exposed):**
  - **Primary monitored metric for restart policy:** **Overall host/system CPU utilization %** calculated from `os.cpus()` tick deltas (`idle` vs `total`) between consecutive monitoring intervals — matching standard multi-core PM2/server health monitoring.
  - **Also reported:** **Node.js process CPU utilization %** calculated from `process.cpuUsage()` deltas divided by elapsed wall-clock time (`hrtime.bigint()`) and normalized by CPU count (plus raw single-core % and RSS/heap memory).
  - Configurable via `CPU_MONITOR_MODE=system|process` (default: `system`), `CPU_THRESHOLD_PERCENT=70`, `CPU_CHECK_INTERVAL_MS=5000`, `CPU_RESTART_COOLDOWN_MS=60000`, `CPU_CONSECUTIVE_BREACHES=1` (default 1 = immediate trigger at `>= 70%`, configurable higher in production to smooth transient spikes).
- **Safe, non-looping restart policy:**
  - When CPU utilization `>= threshold` AND cooldown has elapsed:
    1. Persists a `SystemRestart` record in MongoDB (`triggeredBy`, `metricType`, `cpuUsage`, `processCpuUsage`, `threshold`, `status`, `pm2Managed`, `timestamp`, `notes`).
    2. Logs an `AuditLog` entry (`SYSTEM_RESTART_TRIGGERED`).
    3. If running under PM2 (`process.env.PM_ID` defined) and `CPU_AUTO_RESTART=true`, performs a controlled exit (`process.exit(1)` after flushing DB write) so **PM2** restarts the process cleanly — *never falsely claiming a restart when not managed by PM2*.
    4. If running standalone (no PM2) in dev/test, records status `"simulated_not_pm2_managed"` or `"cooldown_skipped"` truthfully, and exposes a pluggable `restartHandler` for deterministic unit testing.
  - Ring buffer keeps recent samples in memory for instant chart rendering over SSE (`GET /api/system/metrics/stream`).

### 2.4 Durable Scheduled Message Insertion (Task 2.2)
- **Separation of schedule vs. message:**
  - `POST /api/messages/schedule` validates `{ message, day, time, timezone? }` (default timezone: `Asia/Kolkata`).
  - Validates the timestamp is strictly in the future relative to current UTC time.
  - Inserts immediately into `scheduled_jobs` with `status: "Pending"`, `executeAt` (UTC `Date`), `scheduledDay`, `scheduledTime`, and `timezone`. **Does NOT insert into `messages`.**
- **Reliable execution & restart recovery:**
  - `schedulerService` runs a lightweight periodic tick (default every 5 seconds, configurable) querying `scheduled_jobs` where `status === "Pending"` and `executeAt <= new Date()`.
  - Uses **atomic `findOneAndUpdate`** (`{ _id, status: "Pending" } → { $set: { status: "Processing", lockedAt: now }, $inc: { attempts: 1 } }`) to guarantee **zero duplicate execution** even across clustered workers or overlapping ticks.
  - Inserts the actual document into `messages` with a **unique index on `scheduledJobId`** as a second-layer database guarantee against duplicates!
  - Updates `scheduled_jobs` to `status: "Completed"`, `executedAt: new Date()`, `messageId`.
  - On server startup, `schedulerService.recover()` resets any stale `Processing` jobs (older than 2 minutes) back to `Pending` and immediately executes overdue `Pending` jobs — surviving server crashes and restarts cleanly.
- **Cancel & Retry:**
  - `PATCH /api/messages/scheduled/:id/cancel`: atomically cancels `Pending` jobs.
  - `POST /api/messages/scheduled/:id/retry`: resets `Failed` jobs (or reschedules with optional new `day`/`time` if past due).

### 2.5 Authentication, RBAC & Separation of Concerns
- Platform operator/admin accounts live in a dedicated **`auth_users`** collection so the imported **`users`** collection remains strictly pure insurance policyholder data (1,149 real CSV documents).
- JWT stored in `Authorization: Bearer <token>` header (plus optional `HttpOnly` cookie / query token support for SSE or `fetch`-based SSE client with headers).
- Note: For SSE streams where browser `EventSource` cannot send custom headers, we support a short-lived signed SSE query token or `fetch` streaming reader in the frontend so endpoints remain authenticated without exposing secrets.
- Roles:
  - **`Admin`**: Full access — data import, user management, exports, settings, audit logs, system restart history/config, analytics, policies, scheduled messages.
  - **`Operator`**: Search users, view users/policies/analytics, schedule/view/retry/cancel messages, view import history.

---

## 3. Repository Layout

```text
policy_Assessment/
├── docs/
│   ├── dataset-analysis.md
│   ├── architecture.md
│   ├── database-schema.md
│   ├── api-documentation.md
│   └── setup-guide.md
├── backend/
│   ├── ecosystem.config.js          # PM2 configuration
│   ├── package.json
│   ├── .env.example
│   ├── src/
│   │   ├── config/
│   │   │   ├── database.js
│   │   │   ├── env.js
│   │   │   └── swagger.js
│   │   ├── constants/
│   │   │   └── columnMapping.js
│   │   ├── models/
│   │   │   ├── Agent.js
│   │   │   ├── User.js
│   │   │   ├── UserAccount.js
│   │   │   ├── PolicyCategory.js
│   │   │   ├── PolicyCarrier.js
│   │   │   ├── Policy.js
│   │   │   ├── ImportJob.js
│   │   │   ├── ScheduledJob.js
│   │   │   ├── Message.js
│   │   │   ├── AuditLog.js
│   │   │   ├── SystemRestart.js
│   │   │   └── AuthUser.js
│   │   ├── controllers/
│   │   ├── routes/
│   │   ├── services/
│   │   │   ├── importService.js
│   │   │   ├── cpuMonitorService.js
│   │   │   ├── schedulerService.js
│   │   │   ├── auditService.js
│   │   │   ├── exportService.js
│   │   │   └── sseService.js
│   │   ├── workers/
│   │   │   └── importWorker.js
│   │   ├── middleware/
│   │   │   ├── authMiddleware.js
│   │   │   ├── uploadMiddleware.js
│   │   │   ├── validateMiddleware.js
│   │   │   └── errorMiddleware.js
│   │   ├── utils/
│   │   │   ├── logger.js
│   │   │   ├── dateUtils.js
│   │   │   └── normalizeUtils.js
│   │   ├── scripts/
│   │   │   └── seedAuth.js
│   │   ├── app.js
│   │   └── server.js
│   └── tests/
├── frontend/
│   ├── package.json
│   ├── vite.config.ts
│   ├── tsconfig.json
│   └── src/
│       ├── components/
│       ├── pages/
│       ├── layouts/
│       ├── hooks/
│       ├── services/
│       ├── context/
│       ├── types/
│       ├── utils/
│       ├── App.tsx
│       └── main.tsx
└── README.md
```
