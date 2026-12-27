# PolicyPilot — API Documentation (Design Specification)

Interactive OpenAPI/Swagger UI will be served at `/api/docs` once Phase 2 is implemented.

## Authentication
| Method | Endpoint | Auth | Description |
|---|---|---|---|
| `POST` | `/api/auth/login` | Public | Authenticate with email + password; returns JWT & user profile |
| `POST` | `/api/auth/logout` | Any | Audit logout event |
| `GET` | `/api/auth/me` | Any | Current authenticated user profile & role |
| `POST` | `/api/auth/sse-token` | Any | Issue short-lived token (60s) for browser `EventSource` streams |

## Data Import (Task 1.2)
| Method | Endpoint | Auth | Description |
|---|---|---|---|
| `POST` | `/api/import/preview` | Admin | Parse uploaded file (`.csv`, `.xlsx`, `.xls`), return headers, sample rows, stats & auto column mapping |
| `POST` | `/api/import` | Admin | Upload file & spawn Worker Thread import; returns `202` with `jobId` |
| `GET` | `/api/import/jobs` | Admin, Operator | Paginated import history |
| `GET` | `/api/import/jobs/:id` | Admin, Operator | Detailed import job summary & errors |
| `GET` | `/api/import/jobs/:id/progress` | Admin, Operator | Live Server-Sent Events (SSE) progress stream |
| `GET` | `/api/import/mapping/default` | Admin, Operator | Default CSV column → DB field mapping |

## Users & Customers
| Method | Endpoint | Auth | Description |
|---|---|---|---|
| `GET` | `/api/users` | Admin, Operator | Paginated, searchable, filterable customer list (`state`, `gender`, `userType`, `q`) |
| `GET` | `/api/users/:id` | Admin, Operator | Customer detail + associated policies & accounts |
| `GET` | `/api/users/export` | Admin | Export customers as CSV |

## Policies (Tasks 1.3 & 1.4)
| Method | Endpoint | Auth | Description |
|---|---|---|---|
| `GET` | `/api/policies` | Admin, Operator | Paginated, filtered policy listing (`q`, `carrierId`, `categoryId`, `startDate`, `endDate`, `status`, `sort`) |
| `GET` | `/api/policies/search?username=<email>` | Admin, Operator | **Mandatory Task 1.3**: search policies by username (normalized email); optional `searchBy=firstName` |
| `GET` | `/api/policies/aggregate/users` | Admin, Operator | **Mandatory Task 1.4**: MongoDB Aggregation Pipeline user-wise policy grouping (`$lookup`, `$unwind`, `$group`, `$project`, `$sort`) |
| `GET` | `/api/policies/analytics/summary` | Admin, Operator | Dashboard KPIs, carrier/category distributions, expiry insights (Active, Expired, ≤30d, ≤60d, Missing) |
| `GET` | `/api/policies/export` | Admin | Export filtered policies as CSV |
| `GET` | `/api/policies/aggregate/users/export` | Admin | Export user-wise aggregation report as CSV |
| `GET` | `/api/policies/filters/options` | Admin, Operator | Distinct carriers, categories, agents, states for UI filters |
| `GET` | `/api/policies/:id` | Admin, Operator | Single policy detail with populated references |

## System Monitoring (Task 2.1)
| Method | Endpoint | Auth | Description |
|---|---|---|---|
| `GET` | `/api/system/health` | Public | Lightweight service + MongoDB + scheduler + monitor health check |
| `GET` | `/api/system/metrics` | Admin, Operator | Current system & process CPU %, threshold, server status, memory, history |
| `GET` | `/api/system/metrics/stream` | Admin, Operator | Live SSE stream of CPU samples |
| `GET` | `/api/system/restarts` | Admin, Operator | Paginated restart event history |

## Scheduled Messages (Task 2.2)
| Method | Endpoint | Auth | Description |
|---|---|---|---|
| `POST` | `/api/messages/schedule` | Admin, Operator | **Mandatory Task 2.2**: schedule `{ message, day, time, timezone? }` |
| `GET` | `/api/messages/scheduled` | Admin, Operator | Paginated scheduled jobs filtered by `status` |
| `GET` | `/api/messages` | Admin, Operator | Paginated executed messages inserted into `messages` |
| `PATCH` | `/api/messages/scheduled/:id/cancel` | Admin, Operator | Cancel a `Pending` scheduled job |
| `POST` | `/api/messages/scheduled/:id/retry` | Admin, Operator | Retry a `Failed` scheduled job (optional new `day`/`time`) |

## Audit Logs
| Method | Endpoint | Auth | Description |
|---|---|---|---|
| `GET` | `/api/audit-logs` | Admin | Paginated, filterable activity logs (`action`, `outcome`, `actorEmail`, `from`, `to`) |
