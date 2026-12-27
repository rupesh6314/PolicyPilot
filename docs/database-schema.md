# PolicyPilot — MongoDB Database Schema

Database name (default): `policypilot`
ORM/ODM: **Mongoose 8**
Every entity collection uses MongoDB `ObjectId` references — no monolithic denormalized collection.

---

## 1. Entity Relationship Diagram

```mermaid
erDiagram
    AGENTS ||--o{ POLICIES : "agentId"
    USERS ||--o{ POLICIES : "userId"
    USER_ACCOUNTS ||--o{ POLICIES : "accountId"
    POLICY_CATEGORIES ||--o{ POLICIES : "policyCategoryId"
    POLICY_CARRIERS ||--o{ POLICIES : "companyId"
    USERS }o--o{ USER_ACCOUNTS : "accountIds"
    IMPORT_JOBS ||--o{ POLICIES : "importJobId"
    SCHEDULED_JOBS ||--o| MESSAGES : "scheduledJobId"
    AUTH_USERS ||--o{ AUDIT_LOGS : "actorId"
    AUTH_USERS ||--o{ IMPORT_JOBS : "uploadedBy"
    AUTH_USERS ||--o{ SCHEDULED_JOBS : "createdBy"
```

---

## 2. Six Mandatory Assessment Collections

### A. `agents` (`Agent`)
| Field | Type | Constraints / Notes |
|---|---|---|
| `_id` | `ObjectId` | PK |
| `agentName` | `String` | Required, trimmed |
| `agentKey` | `String` | **Unique index**, lowercase normalized name |
| `createdAt`, `updatedAt` | `Date` | Mongoose timestamps |

### B. `users` (`User` — Insurance Policyholders)
| Field | Type | Constraints / Notes |
|---|---|---|
| `_id` | `ObjectId` | PK |
| `firstName` | `String` | Required, trimmed, indexed |
| `dob` | `Date` | Nullable |
| `address` | `String` | Nullable, trimmed |
| `city` | `String` | Nullable, trimmed (preserved from CSV) |
| `phoneNumber` | `String` | Nullable, normalized digits |
| `state` | `String` | Nullable, uppercase 2-char, indexed |
| `zipCode` | `String` | Nullable, normalized (`27104-____` → `27104`) |
| `email` | `String` | **Required, unique index**, lowercase — **username identifier** |
| `gender` | `String` | Nullable enum (`Male`, `Female`, `Other`, `null`) |
| `userType` | `String` | Nullable, trimmed (e.g. `Active Client`) |
| `accountIds` | `[ObjectId]` | Ref `UserAccount` |
| `createdAt`, `updatedAt` | `Date` | Mongoose timestamps |

### C. `user_accounts` (`UserAccount`)
| Field | Type | Constraints / Notes |
|---|---|---|
| `_id` | `ObjectId` | PK |
| `accountName` | `String` | Required, trimmed |
| `accountKey` | `String` | **Unique index**, lowercase normalized |
| `accountType` | `String` | Nullable (`Personal`, `Commercial`) |
| `createdAt`, `updatedAt` | `Date` | Mongoose timestamps |

### D. `policy_categories` (`PolicyCategory` / LOB)
| Field | Type | Constraints / Notes |
|---|---|---|
| `_id` | `ObjectId` | PK |
| `category_name` | `String` | Required, trimmed (exact assessment field name) |
| `categoryKey` | `String` | **Unique index**, lowercase normalized |
| `createdAt`, `updatedAt` | `Date` | Mongoose timestamps |

### E. `policy_carriers` (`PolicyCarrier`)
| Field | Type | Constraints / Notes |
|---|---|---|
| `_id` | `ObjectId` | PK |
| `company_name` | `String` | Required, trimmed (exact assessment field name) |
| `companyKey` | `String` | **Unique index**, lowercase normalized |
| `createdAt`, `updatedAt` | `Date` | Mongoose timestamps |

### F. `policies` (`Policy`)
| Field | Type | Constraints / Notes |
|---|---|---|
| `_id` | `ObjectId` | PK |
| `policyNumber` | `String` | **Required, unique index**, trimmed |
| `policyStartDate` | `Date` | Nullable, indexed |
| `policyEndDate` | `Date` | Nullable, indexed |
| `policyCategoryId` | `ObjectId` | **Required, ref `PolicyCategory`**, indexed |
| `companyId` | `ObjectId` | **Required, ref `PolicyCarrier`**, indexed |
| `userId` | `ObjectId` | **Required, ref `User`**, indexed |
| `accountId` | `ObjectId` | Ref `UserAccount`, indexed |
| `agentId` | `ObjectId` | Ref `Agent`, indexed |
| `policyMode` | `Number` | Nullable (`6`, `12`) |
| `policyType` | `String` | Nullable (`Single`, `Package`) |
| `premiumAmount` | `Number` | Nullable |
| `premiumAmountWritten` | `Number` | Nullable |
| `producer` | `String` | Nullable |
| `csr` | `String` | Nullable |
| `originalApplicantName` | `String` | Preserves row `firstname` if email collided |
| `originalAccountName` | `String` | Preserves row `account_name` |
| `importJobId` | `ObjectId` | Ref `ImportJob`, indexed |
| `createdAt`, `updatedAt` | `Date` | Mongoose timestamps |

**Additional compound index:** `{ userId: 1, policyEndDate: -1 }`, `{ companyId: 1, policyCategoryId: 1 }`.

---

## 3. Operational & Platform Collections

### `import_jobs` (`ImportJob`)
- `jobId` (`String`, unique), `filename`, `storedPath`, `mimeType`, `fileSize`, `fileExtension`
- `totalRecords`, `processedRecords`, `successfulRecords`, `failedRecords`, `duplicateRecords`, `updatedRecords`
- `status` (`Pending` | `Processing` | `Completed` | `Partially Completed` | `Failed`)
- `columnMapping` (`Mixed`), `entityCounts` (`{ agents, users, userAccounts, categories, carriers, policies }`)
- `errors` (capped array of `{ row, policyNumber, email, field, message }`, plus `totalErrors`)
- `uploadedBy` (`ObjectId` ref `AuthUser`), `startedAt`, `completedAt`, `durationMs`

### `scheduled_jobs` (`ScheduledJob`)
- `message` (`String`, required)
- `scheduledDay` (`String`, `YYYY-MM-DD`)
- `scheduledTime` (`String`, `HH:mm`)
- `timezone` (`String`, default `Asia/Kolkata`)
- `executeAt` (`Date`, UTC, indexed)
- `status` (`Pending` | `Processing` | `Completed` | `Failed` | `Cancelled`, indexed)
- `attempts` (`Number`, default 0), `lastError` (`String`), `lockedAt` (`Date`), `executedAt` (`Date`)
- `messageId` (`ObjectId` ref `Message`)
- `createdBy` (`ObjectId` ref `AuthUser`)
- Compound index: `{ status: 1, executeAt: 1 }`

### `messages` (`Message`)
- `content` (`String`, required)
- `scheduledJobId` (`ObjectId` ref `ScheduledJob`, **unique sparse index** — prevents duplicate inserts!)
- `scheduledFor` (`Date`), `timezone` (`String`), `insertedAt` (`Date`)
- `createdBy` (`ObjectId` ref `AuthUser`)

### `system_restarts` (`SystemRestart`)
- `metricType` (`system` | `process`)
- `cpuUsage` (`Number`), `processCpuUsage` (`Number`), `threshold` (`Number`)
- `status` (`triggered` | `simulated_not_pm2_managed` | `cooldown_skipped` | `error`)
- `pm2Managed` (`Boolean`), `pmId` (`String`), `pid` (`Number`), `reason` (`String`), `triggeredAt` (`Date`, indexed)

### `audit_logs` (`AuditLog`)
- `actorId` (`ObjectId` ref `AuthUser`, nullable for system events)
- `actorEmail` (`String`), `actorRole` (`String`)
- `action` (`String`, indexed — e.g. `AUTH_LOGIN`, `IMPORT_STARTED`, `IMPORT_COMPLETED`, `POLICY_SEARCH`, `MESSAGE_SCHEDULED`, `MESSAGE_EXECUTED`, `MESSAGE_CANCELLED`, `MESSAGE_RETRIED`, `DATA_EXPORT`, `SYSTEM_RESTART_TRIGGERED`)
- `resource` (`String`), `resourceId` (`String`)
- `outcome` (`success` | `failure`)
- `metadata` (`Mixed` — sanitized, never passwords/tokens/PII)
- `ipAddress` (`String`), `createdAt` (`Date`, indexed)

### `auth_users` (`AuthUser` — Platform Operators & Admins)
- `name` (`String`), `email` (`String`, **unique index**, lowercase), `passwordHash` (`String`, bcrypt, `select: false`)
- `role` (`Admin` | `Operator`), `isActive` (`Boolean`, default `true`), `lastLoginAt` (`Date`)
- Kept intentionally separate from `users` so imported insurance customer counts remain exact.
