# PolicyPilot — Dataset Analysis & Field Mapping

**Source file:** `C:\Users\rupes\Downloads\data-sheet - Node js Assesment (2) (1).csv`
**File size:** 350,539 bytes (~342 KB)
**Total columns:** 28
**Total data rows:** 1,198 (all rows have exactly 28 columns; 0 exact duplicate rows; 0 malformed row lengths)
**Inspection date:** 2026-12-23

---

## 1. Key Findings & Architectural Decisions

1. **No dedicated `username` column:**
   - The CSV does **not** contain a `username` field.
   - **Decision:** Use normalized lowercase `email` as the unique username identifier for `GET /api/policies/search?username=<email>`. Also support optional fuzzy/explicit search by `firstName` via a separate query parameter or fallback filter while keeping exact email lookup unambiguous.
2. **Duplicate emails across rows (47 collisions):**
   - `email` has **1,149 unique case-insensitive values** across **1,198 rows** (`0` empty, `0` invalid format).
   - 45 emails appear twice; 2 emails appear three times (`eidac@hotmail.com`, `harryh@optonline.net`).
   - *Important data anomaly:* In all 47 repeated-email groups, the rows carry different `firstname` and `account_name` values (characteristic of anonymized assessment datasets where synthetic email lists wrap around).
   - **Decision:** Per the assessment requirement (*"The same user must not be inserted multiple times just because they have multiple policies"*), deduplicate the `users` collection strictly by normalized lowercase `email` (unique index). This yields **1,149 unique `User` documents** and **1,198 unique `Policy` documents** (with 45 users holding 2 policies and 2 users holding 3 policies). To prevent silent data loss, each `Policy` document preserves `originalApplicantName` / `originalAccountName` metadata when imported.
3. **Policy numbers are strictly unique:**
   - `policy_number` has **1,198 unique values** across **1,198 rows** (`0` empty, `0` duplicates).
4. **Quoted commas in CSV values:**
   - At least one `company_name` value contains an embedded comma inside RFC-4180 quotes. Therefore, the Worker Thread parser must use a proper CSV/XLSX parser (`csv-parse` for CSV, `xlsx` / SheetJS for `.xlsx`/`.xls`) — never naive string splitting.
5. **Carrier `_Copy` suffix variants:**
   - 46 unique `company_name` values exist, including 6 Nationwide pairs with a `_Copy` suffix (e.g., `Nationwide Prop & Cas Ins Co` vs `Nationwide Prop & Cas Ins Co_Copy`).
   - **Decision:** Preserve exact trimmed `company_name` values so source data is not mutated silently. Flag `_Copy` variants in data-quality notes and analytics tooltips.
6. **Repeated `account_name` values:**
   - `account_name` has **1,193 unique values** across 1,198 rows; 5 names repeat identically at rows offset by 100 (rows 2/102 through 6/106), pointing to different emails and policy numbers.
   - **Decision:** Deduplicate `user_accounts` by normalized `accountName` (case-insensitive unique key) and link each policy via `accountId`.
7. **Historical date range & expiry status:**
   - `policy_start_date` range: `2018-02-23` to `2019-07-19`
   - `policy_end_date` range: `2019-02-23` to `2020-07-19`
   - All `dob`, `policy_start_date`, and `policy_end_date` values are clean ISO `YYYY-MM-DD`, with `0` invalid dates and `0` rows where `start_date > end_date`.
   - As of `2026-12-23`, **100% of imported policies from this CSV are Expired**. Policy expiry dashboards will report these real dates accurately without fabricating active records.

---

## 2. Complete Column Profile (28 Columns)

| # | CSV Column | Non-Empty | Empty | Unique | Target Collection | Target Field | Notes |
|---|---|---|---|---|---|---|---|
| 0 | `agent` | 1,198 | 0 | 3 | `agents` | `agentName` | Alex Watson (458), John Snow (398), Rita Ora (342) |
| 1 | `userType` | 1,198 | 0 | 1 | `users` | `userType` | `Active Client` for all rows |
| 2 | `policy_mode` | 1,198 | 0 | 2 | `policies` | `policyMode` | `12` (668), `6` (530) — stored as Number |
| 3 | `producer` | 1,198 | 0 | 50 | `policies` | `producer` | Preserved policy metadata |
| 4 | `policy_number` | 1,198 | 0 | 1,198 | `policies` | `policyNumber` | Unique identifier |
| 5 | `premium_amount_written` | 0 | 1,198 | 0 | `policies` | `premiumAmountWritten` | All empty — stored as `null` |
| 6 | `premium_amount` | 1,198 | 0 | 962 | `policies` | `premiumAmount` | Stored as Number |
| 7 | `policy_type` | 1,198 | 0 | 2 | `policies` | `policyType` | `Single` (1,072), `Package` (126) |
| 8 | `company_name` | 1,198 | 0 | 46 | `policy_carriers` | `company_name` | 6 `_Copy` variants preserved verbatim |
| 9 | `category_name` | 1,198 | 0 | 19 | `policy_categories` | `category_name` | Personal Auto (529), Homeowners (232), etc. |
| 10 | `policy_start_date` | 1,198 | 0 | 344 | `policies` | `policyStartDate` | ISO `YYYY-MM-DD` → UTC `Date` |
| 11 | `policy_end_date` | 1,198 | 0 | 316 | `policies` | `policyEndDate` | ISO `YYYY-MM-DD` → UTC `Date` |
| 12 | `csr` | 1,198 | 0 | 66 | `policies` | `csr` | Preserved policy metadata |
| 13 | `account_name` | 1,198 | 0 | 1,193 | `user_accounts` | `accountName` | Linked via `policies.accountId` & `users.accountIds` |
| 14 | `email` | 1,198 | 0 | 1,149 | `users` | `email` | Lowercased; **unique username identifier** |
| 15 | `gender` | 735 | 463 | 2 | `users` | `gender` | `Male` (407), `Female` (328), `null` (463) |
| 16 | `firstname` | 1,198 | 0 | 1,198 | `users` | `firstName` | Full applicant name in source CSV |
| 17 | `city` | 1,180 | 18 | 96 | `users` | `city` | 18 empty → `null` |
| 18 | `account_type` | 1,198 | 0 | 2 | `user_accounts` | `accountType` | `Personal` (847), `Commercial` (351) |
| 19 | `phone` | 1,198 | 0 | 1,064 | `users` | `phoneNumber` | 923 plain 10-digit + 275 `(XXX) XXX-XXXX` → normalized digits |
| 20 | `address` | 1,180 | 18 | 774 | `users` | `address` | 18 empty → `null` |
| 21 | `state` | 1,180 | 18 | 8 | `users` | `state` | Uppercased 2-letter code; 18 empty → `null` |
| 22 | `zip` | 1,180 | 18 | 742 | `users` | `zipCode` | 1,117 `ZIP+4`, 60 `5-digit`, 3 malformed `27104-____` → cleaned to `27104`, 18 `null` |
| 23 | `dob` | 1,198 | 0 | 402 | `users` | `dob` | ISO `YYYY-MM-DD` → UTC `Date` |
| 24 | `primary` | 0 | 1,198 | 0 | — | — | Unused empty column; recorded in column mapping |
| 25 | `Applicant ID` | 0 | 1,198 | 0 | — | — | Unused empty column; recorded in column mapping |
| 26 | `agency_id` | 0 | 1,198 | 0 | — | — | Unused empty column; recorded in column mapping |
| 27 | `hasActive ClientPolicy` | 0 | 1,198 | 0 | — | — | Unused empty column; recorded in column mapping |

---

## 3. Normalization Rules Applied During Worker Import

| Field | Transformation |
|---|---|
| `email` | `trim().toLowerCase()`, validated via email regex |
| `phone` | Strip all non-digits (`replace(/\D/g, '')`); keep 10-digit canonical value (or raw trimmed if non-standard length) |
| `zip` | Trim; if matching `/^\d{5}-_+$/`, strip trailing `-____` to 5-digit ZIP; empty → `null` |
| `state` | `trim().toUpperCase()`; empty → `null` |
| `gender` | Normalize casing (`Male`/`Female`/other); empty → `null` |
| `dob`, `policy_start_date`, `policy_end_date` | Parse ISO `YYYY-MM-DD`, Excel serial dates, and common `M/D/YYYY` strings into UTC `Date` objects |
| `premium_amount`, `premium_amount_written` | Strip currency symbols/commas and parse finite `Number`, else `null` |
| `policy_mode` | Parse integer (`6`, `12`), else `null` |
| Entity keys (`agent`, `company_name`, `category_name`, `account_name`) | Collapse redundant whitespace, trim; match case-insensitively via normalized lookup key (`*Key`) to prevent duplicates |

---

## 4. Expected Post-Import Collection Counts (Full Assessment CSV)

| Collection | Expected Documents |
|---|---|
| `agents` | **3** |
| `users` | **1,149** |
| `user_accounts` | **1,193** |
| `policy_categories` | **19** |
| `policy_carriers` | **46** |
| `policies` | **1,198** |
| Duplicate rows skipped (on re-import) | **1,198** (idempotent re-upload) |
