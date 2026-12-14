# GAUGE — Database, Auth & RBAC ERD

> **Status:** Phase 1 (database schema), Phase 2 (authentication), and Phase 3 (RBAC enforcement for the current API) are implemented. MFA is deferred. Assessment/finding/report CRUD is still browser-local, so its model policies will be wired when those APIs replace `localStorage`.
> **Purpose:** define the target relational model for (1) a proper MySQL database, (2) real authentication, and (3) role-based authorization, replacing the frontend `localStorage` workspace, the hardcoded demo login (`frontend/src/auth/demoUsers.ts`), and the demo-only role switcher.

---

## 1. Scope and source of truth

This ERD is derived from the **current working app**, not the older proposal in `docs/project_details.md` §7:

| Current source | What it defines |
|---|---|
| `frontend/src/types.ts` | Domain entities: Assessment, Target, Scan, ReconEntry, Finding, Checklist, ScoreSnapshot, ActivityEntry, WorkspaceProfile |
| `frontend/src/lib/scoring.ts` | Score rule and severity weights |
| `frontend/src/auth/demoUsers.ts` + `pages/Login.tsx` | Current fake auth (3 accounts, password `password`) |
| `frontend/src/store/AppStore.tsx` | `canMutate = role !== 'Viewer'`, `canMarkFixed = role === 'Assessor' \|\| Admin` |
| `backend/routes/api.php` + `config/scanner.php` | File-backed scan jobs (ULID ids), ZAP/Nmap, scope validation |
| `README.md` | Core rules: AI never confirms, rejecting needs a note, raw output preserved, scans need authorization |

The target schema keeps the current UX contract (same pages, same fields) while moving every fact to the server.

---

## 2. Design decisions (locked for this ERD)

| # | Decision | Rationale |
|---|---|---|
| D1 | **MySQL 8**, InnoDB, `utf8mb4` | Matches `docs/project_details.md`; InnoDB gives FKs + transactions |
| D2 | **ULID primary keys** (`char(26)`) on user, domain, and RBAC tables | Non-enumerable API ids, sortable by time, consistent with existing scan job ids. `personal_access_tokens` keeps its package-standard `bigint` id |
| D3 | **Human-readable references** (`A-001`, `F-001`) stored as `reference`, unique **per workspace/assessment** | Keeps the current UI ids while PKs stay opaque. Targets and scans are identified by their ULIDs (scans additionally expose a short display id) |
| D4 | **Workspace = tenant** | The frontend already calls the persisted dataset a "workspace". A user can hold a different role in each workspace |
| D5 | **Role lives on workspace membership**, not on `users` | One identity, many workspaces, least privilege per context |
| D6 | **RBAC = roles ⇄ permissions** (not a hardcoded enum) | "Admin/Assessor/Viewer" become seeded system roles; custom roles stay possible |
| D7 | **Sanctum SPA cookie auth** (stateful session), tokens only for CLI/integration | No credentials or tokens in the browser bundle; HttpOnly + CSRF |
| D8 | **Server is authoritative**; the UI only hides/disables actions | Real `403`s from Policies/Gates, never client-side role checks alone |
| D9 | **AI writes only `ai_analyses`** — never `findings.status`, `verified_by`, or score | Enforces the product's #1 rule at the schema/permission level |
| D10 | **Raw scanner output is append-only** in `scan_artifacts` with a SHA-256 hash | Traceability; parsed data lives in separate tables |
| D11 | **Immutable history** for verdicts, score changes, and audit | `finding_verdicts`, `score_snapshots`, `activity_logs` are append-only |
| D12 | UTC storage, `date` for calendar dates, decimal for CVSS | Avoids timezone/rounding bugs |

### Naming and type conventions

- Table names **plural snake_case**; FK columns `<entity>_id`; timestamps `created_at` / `updated_at`; soft delete `deleted_at`.
- Status/severity stored as **string + CHECK constraint** (not MySQL `ENUM`) so adding a value is a data migration, not a schema lock. Stored values are machine keys; display labels are mapped in the frontend.
- Every child of an assessment carries `assessment_id`; tables that are queried across assessments also carry `workspace_id` (denormalized for tenant-safe indexes). Consistency is enforced in the service layer and, where possible, by composite FKs.

---

## 3. ERD 0 — System context (all phases)

```mermaid
erDiagram
    USERS ||--o{ WORKSPACE_MEMBERS : "joins via"
    WORKSPACES ||--o{ WORKSPACE_MEMBERS : "has"
    ROLES ||--o{ WORKSPACE_MEMBERS : "assigned to"
    ROLES ||--o{ PERMISSION_ROLE : "grants"
    PERMISSIONS ||--o{ PERMISSION_ROLE : "granted by"
    WORKSPACES ||--o{ WORKSPACE_INVITATIONS : "invites"
    USERS ||--o{ WORKSPACE_INVITATIONS : "sends"

    WORKSPACES ||--o{ ASSESSMENTS : "owns"
    ASSESSMENTS ||--o{ ASSESSMENT_ASSIGNMENTS : "scopes"
    USERS ||--o{ ASSESSMENT_ASSIGNMENTS : "assigned"
    ROLES ||--o{ ASSESSMENT_ASSIGNMENTS : "grants"

    ASSESSMENTS ||--o{ TARGETS : "defines"
    TARGETS ||--o{ TARGET_SCOPES : "authorizes"
    TARGETS |o--o{ SCANS : "receives"
    ASSESSMENTS ||--o{ SCANS : "tracks"
    SCANS ||--o{ SCAN_ARTIFACTS : "preserves"
    SCANS |o--o{ RECON_ENTRIES : "produces"
    SCANS |o--o{ FINDINGS : "identifies"
    ASSESSMENTS ||--o{ FINDINGS : "contains"
    FINDINGS ||--o{ FINDING_VERDICTS : "audited by"
    FINDINGS ||--o| REMEDIATIONS : "remediated by"
    FINDINGS ||--o{ AI_ANALYSES : "explained by"
    ASSESSMENTS ||--o{ CHECKLISTS : "has"
    CHECKLISTS ||--o{ CHECKLIST_ITEMS : "contains"
    ASSESSMENTS ||--o{ SCORE_SNAPSHOTS : "records"
    ASSESSMENTS ||--o{ REPORTS : "produces"

    WORKSPACES ||--o{ ACTIVITY_LOGS : "audits"
    WORKSPACES ||--o{ SETTINGS : "configures"
    WORKSPACES ||--o{ INTEGRATIONS : "connects"

    USERS ||--o{ SESSIONS : "authenticates"
    USERS ||--o{ PERSONAL_ACCESS_TOKENS : "issues"
    USERS ||--o{ AUTH_EVENTS : "generates"
    USERS ||--o{ PASSWORD_HISTORIES : "retains"
    USERS ||--o{ NOTIFICATIONS : "receives"
```

**Reading the phases:** the three sections below zoom into the same model — core assessment data, authentication, and role-based access control.

---

## 4. ERD 1 — Core database (assessment domain)

```mermaid
erDiagram
    WORKSPACES ||--o{ ASSESSMENTS : "owns"
    WORKSPACES ||--o{ TARGETS : "scopes"
    WORKSPACES ||--o{ SCANS : "runs"
    WORKSPACES ||--o{ FINDINGS : "tracks"
    ASSESSMENTS ||--o{ TARGETS : "defines"
    ASSESSMENTS ||--o{ SCANS : "contains"
    ASSESSMENTS ||--o{ FINDINGS : "contains"
    ASSESSMENTS ||--o{ RECON_ENTRIES : "collects"
    ASSESSMENTS ||--o{ CHECKLISTS : "has"
    ASSESSMENTS ||--o{ SCORE_SNAPSHOTS : "records"
    ASSESSMENTS ||--o{ REPORTS : "produces"
    TARGETS ||--o{ TARGET_SCOPES : "authorizes"
    TARGETS |o--o{ SCANS : "receives"
    SCANS ||--o{ SCAN_ARTIFACTS : "preserves"
    SCANS |o--o{ FINDINGS : "identifies"
    SCANS |o--o{ RECON_ENTRIES : "produces"
    FINDINGS ||--o{ FINDING_VERDICTS : "audited by"
    FINDINGS ||--o| REMEDIATIONS : "has"
    FINDINGS ||--o{ AI_ANALYSES : "analyzed by"
    CHECKLISTS ||--o{ CHECKLIST_ITEMS : "contains"

    WORKSPACES {
        ulid id PK
        string name
        string slug UK
        string timezone
        json settings
        ulid created_by FK
        datetime created_at
        datetime updated_at
        datetime deleted_at
    }

    ASSESSMENTS {
        ulid id PK
        ulid workspace_id FK
        string reference
        string name
        string status
        ulid lead_user_id FK
        date period_start
        date period_end
        ulid created_by FK
        datetime created_at
        datetime updated_at
        datetime deleted_at
    }

    TARGETS {
        ulid id PK
        ulid workspace_id FK
        ulid assessment_id FK
        string name
        string url
        string domain
        string authorization_reference
        string authorization_status
        json authorized_ports
        boolean is_primary
        date valid_from
        date valid_until
        ulid created_by FK
        datetime created_at
        datetime updated_at
        datetime deleted_at
    }

    TARGET_SCOPES {
        ulid id PK
        ulid target_id FK
        string kind
        string value
        boolean is_exclusion
        string note
        datetime created_at
        datetime updated_at
    }

    SCANS {
        ulid id PK
        ulid workspace_id FK
        ulid assessment_id FK
        ulid target_id FK
        ulid initiated_by FK
        string tool
        string profile
        string origin
        string status
        string source_file
        datetime started_at
        datetime finished_at
        int duration_ms
        int alert_count
        int finding_count
        int host_count
        int open_port_count
        text error_message
        json request_payload
        datetime authorization_confirmed_at
        ulid authorization_confirmed_by FK
        datetime created_at
        datetime updated_at
        datetime deleted_at
    }

    SCAN_ARTIFACTS {
        ulid id PK
        ulid scan_id FK
        string kind
        string disk
        string path
        string mime_type
        bigint bytes
        char64 sha256
        longtext content
        datetime created_at
    }

    RECON_ENTRIES {
        ulid id PK
        ulid assessment_id FK
        ulid scan_id FK
        string kind
        string host
        string port
        string protocol
        string state
        string service
        string product
        string version
        string value
        string source
        datetime collected_at
        datetime created_at
        datetime updated_at
    }

    FINDINGS {
        ulid id PK
        ulid workspace_id FK
        ulid assessment_id FK
        ulid scan_id FK
        ulid target_id FK
        string reference
        string title
        string severity
        string status
        string source
        string source_key
        string endpoint
        string method
        string url
        string param
        text description
        string confidence
        longtext evidence
        text reference_text
        text impact
        text suggested_fix
        string plugin_id
        string cwe_id
        decimal cvss_score
        date found_at
        ulid created_by FK
        ulid verified_by FK
        datetime verified_at
        text verdict_note
        datetime created_at
        datetime updated_at
        datetime deleted_at
    }

    FINDING_VERDICTS {
        ulid id PK
        ulid finding_id FK
        ulid user_id FK
        string decision
        text note
        datetime decided_at
        datetime created_at
    }

    REMEDIATIONS {
        ulid id PK
        ulid finding_id FK
        ulid owner_user_id FK
        string owner_name
        date due_date
        string status
        text retest_note
        ulid fixed_by FK
        datetime fixed_at
        datetime created_at
        datetime updated_at
    }

    AI_ANALYSES {
        ulid id PK
        ulid finding_id FK
        string kind
        string provider
        string model
        string prompt_version
        char64 input_hash
        json payload
        text limitations
        string priority
        text priority_reason
        string status
        text error_message
        int tokens_input
        int tokens_output
        ulid generated_by FK
        datetime generated_at
        boolean is_verified
        datetime created_at
    }

    CHECKLISTS {
        ulid id PK
        ulid assessment_id FK
        string name
        ulid created_by FK
        datetime created_at
        datetime updated_at
        datetime deleted_at
    }

    CHECKLIST_ITEMS {
        ulid id PK
        ulid checklist_id FK
        string label
        string status
        text note
        int position
        ulid updated_by FK
        datetime created_at
        datetime updated_at
    }

    SCORE_SNAPSHOTS {
        ulid id PK
        ulid assessment_id FK
        smallint score
        string reason
        ulid trigger_finding_id FK
        ulid recorded_by FK
        datetime recorded_at
        datetime created_at
    }

    REPORTS {
        ulid id PK
        ulid workspace_id FK
        ulid assessment_id FK
        string title
        json sections
        string format
        string status
        json payload
        string file_disk
        string file_path
        char64 file_sha256
        ulid generated_by FK
        datetime generated_at
        datetime created_at
        datetime updated_at
    }

    ACTIVITY_LOGS {
        ulid id PK
        ulid workspace_id FK
        ulid actor_id FK
        string action
        string subject_type
        ulid subject_id
        string description
        json properties
        string ip_address
        text user_agent
        datetime created_at
    }

    SETTINGS {
        ulid id PK
        ulid workspace_id FK
        string group
        string key
        text value
        boolean is_encrypted
        ulid updated_by FK
        datetime created_at
        datetime updated_at
    }

    INTEGRATIONS {
        ulid id PK
        ulid workspace_id FK
        string provider
        boolean enabled
        json config
        string status
        datetime last_checked_at
        datetime created_at
        datetime updated_at
    }
```

### 4.1 Entity notes and invariants

| Entity | Notes / enforced rules |
|---|---|
| `workspaces` | Tenant root. Every domain table is reachable from it. `settings` holds non-relational workspace preferences. |
| `assessments` | `reference` (`A-001`) unique per workspace. `status`: `draft → queued → running → completed/failed`. `lead_user_id` replaces the free-text `assessor`. `period_start/period_end` replace the `dates` string. |
| `targets` | `authorization_status`: `pending`, `authorized`, `expired`, `revoked`. **CHECK:** `valid_until >= valid_from`. `is_primary` maps to the current single `Assessment.targetId`. `authorized_ports` is JSON (`["80","443"]`) because it is a display list, not a queryable relation. |
| `target_scopes` | Normalized `authorizedIps[]`, `includedEndpoints[]`, `exclusions[]`, plus `domain`/`url`/`cidr`. `kind`: `ip`, `cidr`, `domain`, `url`, `endpoint`, `port`, `other`. `is_exclusion` distinguishes allow-list rows from exclusions. |
| `scans` | `tool`: `zap`, `nmap`, `burp`, `nuclei`. `profile`: `baseline`, `full`, `crawl`, `audit`, `default`. `origin`: `live`, `import`. `status`: `pending`, `running`, `completed`, `failed`, `cancelled`. Counts are denormalized for the history table. `authorization_confirmed_at/by` is the auditable proof that a human confirmed authorization. |
| `scan_artifacts` | Append-only. `kind`: `request`, `status`, `report`, `log`, `raw`. Large outputs stay on disk (`disk` + `path`); small imports may also keep `content`. `sha256` proves the raw output was not modified. This is the ONLY home for untouched scanner output. |
| `recon_entries` | `kind`: `host`, `dns`, `port`, `endpoint`. Port rows use `host/port/protocol/state/service/product/version`; host/DNS rows use `value`. |
| `findings` | `severity`: `critical`, `high`, `medium`, `low`, `informational`. `status`: `pending`, `confirmed`, `rejected`. `source`: `zap`, `nmap`, `burp`, `nuclei`, `assessor`. `source_key` is the dedupe key (`pluginid+method+url` for ZAP; `source+type+host+path` for Burp; `template-id+matched-at` for Nuclei; `null` for manual). **UNIQUE** `(assessment_id, source, source_key)`; MySQL allows multiple `NULL`s, so manual findings are unaffected. `reference` (`F-001`) unique per assessment. `verified_by/verified_at/verdict_note` hold the **current** verdict; history is in `finding_verdicts`. |
| `finding_verdicts` | Append-only audit of every decision (`confirmed`, `rejected`, `reset_pending`). **CHECK:** `decision = 'rejected'` requires `note IS NOT NULL`. Writing a verdict + updating the finding + inserting a score snapshot happens in **one transaction**. |
| `remediations` | 1:1 with a finding and only valid for `status = confirmed`. `status`: `open`, `in_progress`, `ready_for_retest`, `fixed`. **CHECK:** `status = 'fixed'` requires `retest_note` and `fixed_at`. `owner_user_id` is nullable because the owner may be an external developer; `owner_name` keeps the external name. |
| `ai_analyses` | `kind`: `interpretation`, `remediation`. Structured output lives in `payload` JSON (validated server-side). Every row is advisory: `is_verified` is always `false`, and **no FK or trigger lets AI touch `findings.status`**. `prompt_version` + `input_hash` make results reproducible and cacheable. |
| `checklists` / `checklist_items` | Items are normalized (not a JSON blob) because each item is updated independently by the verification UI. `status`: `not_tested`, `passed`, `failed`, `not_applicable`. `position` preserves order. Checklists never affect the score. |
| `score_snapshots` | Append-only history for the Overview chart. `reason`: `assessment_created`, `scan_imported`, `verdict_changed`, `remediation_changed`, `manual_reset`. **CHECK:** `0 <= score <= 100`. |
| `reports` | `sections` is the chosen 11-section set; `payload` is the immutable generated snapshot so a later finding edit cannot silently alter a past report. `file_path` + `file_sha256` reference the exported artifact. |
| `activity_logs` | Append-only real audit trail (replaces the fake localStorage activity list). `properties` stores before/after values. No `updated_at`/`deleted_at` by design. |
| `settings` | Workspace-scoped key/value. `is_encrypted` marks secrets (AI/tool credentials) that are encrypted at rest. **Never returned to the browser in plaintext.** |
| `integrations` | Non-secret connection metadata and health for `zap`, `nmap`, `burp`, `nuclei`, `gemini`, `openai`, `deepseek`. Secrets live in encrypted `settings` (or env), never in `config`. |

### 4.2 Scoring (stored vs computed)

```
score = max(0, 100 − Σ severity_weight(f) | f.status = 'confirmed' AND f.remediation.status != 'fixed')
weights: critical 25 · high 15 · medium 8 · low 3 · informational 0
```

- The **current** score is computed from findings; `score_snapshots` stores the timeline.
- A snapshot is written whenever a verdict or remediation changes the score, inside the same transaction.
- Weights stay in application config (`lib/scoring.ts`) for now. If admins must tune them later, add a `scoring_profiles` table — deliberately **not** included yet.

### 4.3 Scan authorization gate (server-side)

A scan insert is only valid when **all** are true:

1. `targets.authorization_status = 'authorized'`;
2. `now()` is between `valid_from` and `valid_until`;
3. the requested host matches an allowed `target_scopes` row (`is_exclusion = false`) and matches **no** exclusion row;
4. `scans.authorization_confirmed_at` and `authorization_confirmed_by` are set;
5. for active profiles (`full`, `audit`) the matching `*_ALLOW_ACTIVE` flag is enabled.

This is enforced in the scan service/policy. A pure DB CHECK cannot express URL matching, so the service is the source of truth and the `authorization_confirmed_*` columns provide the audit trail.

---

## 5. ERD 2 — Authentication

```mermaid
erDiagram
    USERS ||--o{ SESSIONS : "owns"
    USERS ||--o{ PERSONAL_ACCESS_TOKENS : "issues"
    USERS ||--o{ AUTH_EVENTS : "produces"
    USERS ||--o{ PASSWORD_HISTORIES : "keeps"
    USERS ||--o{ WORKSPACE_INVITATIONS : "sends"
    USERS ||--o{ NOTIFICATIONS : "receives"

    USERS {
        ulid id PK
        string name
        string email UK
        datetime email_verified_at
        string password
        datetime password_changed_at
        string status
        string remember_token
        boolean two_factor_enabled
        text two_factor_secret
        text two_factor_recovery_codes
        datetime two_factor_confirmed_at
        datetime last_login_at
        string last_login_ip
        datetime locked_until
        string locale
        string timezone
        datetime created_at
        datetime updated_at
        datetime deleted_at
    }

    SESSIONS {
        string id PK
        ulid user_id FK
        string ip_address
        text user_agent
        longtext payload
        int last_activity
    }

    PASSWORD_RESET_TOKENS {
        string email PK
        string token
        datetime created_at
    }

    PERSONAL_ACCESS_TOKENS {
        bigint id PK
        string tokenable_type
        ulid tokenable_id FK
        string name
        string token UK
        text abilities
        datetime last_used_at
        datetime expires_at
        datetime created_at
        datetime updated_at
    }

    AUTH_EVENTS {
        ulid id PK
        ulid user_id FK
        string email
        string event
        string ip_address
        text user_agent
        datetime created_at
    }

    PASSWORD_HISTORIES {
        ulid id PK
        ulid user_id FK
        string password_hash
        datetime created_at
    }

    WORKSPACE_INVITATIONS {
        ulid id PK
        ulid workspace_id FK
        string email
        ulid role_id FK
        string token_hash UK
        ulid invited_by FK
        datetime expires_at
        datetime accepted_at
        ulid accepted_by FK
        datetime created_at
        datetime updated_at
    }

    NOTIFICATIONS {
        uuid id PK
        string type
        string notifiable_type
        ulid notifiable_id FK
        text data
        datetime read_at
        datetime created_at
        datetime updated_at
    }
```

### 5.1 Auth model

| Topic | Design |
|---|---|
| **Auth mechanism** | Laravel Sanctum **SPA mode**: stateful session cookie (`HttpOnly`, `Secure`, `SameSite=Lax`) + CSRF (`/sanctum/csrf-cookie`). No JWT in `localStorage`. |
| **Credential storage** | `users.password` only, hashed with **Argon2id**. Plaintext and reversible encryption are never used. |
| **Roles in the payload** | `GET /api/v1/auth/me` returns the user + workspace memberships + effective permission keys for the active workspace. It returns **no** password, secrets, or MFA material. |
| **Sessions** | `SESSION_DRIVER=database`; idle timeout (e.g. 30 min) + absolute lifetime (e.g. 8 h); logout invalidates the row and regenerates the CSRF token. |
| **Password reset** | `password_reset_tokens` stores a **hash**, single use, 60-minute expiry. Completing a reset invalidates all other sessions and appends to `password_histories`. |
| **Password history** | Optional guard against reuse of the last *n* hashes (checked at reset/change). |
| **MFA** | Optional/second-phase: TOTP secret + recovery codes encrypted at rest (`APP_KEY` via Laravel `encrypted` cast). `two_factor_confirmed_at` gates enforcement. |
| **Brute force** | Rate limit login (`5/min` per email+IP) and password reset (`3/min`). `locked_until` supports temporary lockout; every attempt is written to `auth_events` (success and failure). |
| **Email verification** | `email_verified_at`; invited users are verified on invite acceptance. |
| **API tokens** | `personal_access_tokens` (Sanctum package schema, `bigint` id) for CLI/integrations only. Abilities use the same permission keys as RBAC. Tokens are hashed by Sanctum and shown once. |
| **Account status** | `active`, `invited`, `suspended`, `deactivated`. Non-active users cannot authenticate; suspended users keep their data but lose access. |
| **Invitations** | Admin invites by email → `workspace_invitations` stores a hashed token + target role. Accepting creates/activates the `workspace_members` row. |
| **Queue tables** | Laravel `jobs`, `job_batches`, `failed_jobs` (standard) carry scan jobs. They are infrastructure, not domain entities, so they are not drawn. |

### 5.2 Auth flow

```mermaid
sequenceDiagram
    participant SPA as React SPA
    participant API as Laravel API
    participant DB as MySQL

    SPA->>API: GET /sanctum/csrf-cookie
    API-->>SPA: XSRF-TOKEN cookie
    SPA->>API: POST /api/v1/auth/login {email, password}
    API->>DB: users lookup + password verify (Argon2id)
    API->>DB: insert auth_events (success/failure)
    alt invalid or locked
        API-->>SPA: 422 generic error (rate limited)
    else valid
        API->>DB: regenerate session row (sessions)
        API->>DB: load workspace_members + role permissions
        API-->>SPA: user, memberships, permissions (no secrets)
    end
    SPA->>API: GET /api/v1/auth/me
    API-->>SPA: hydrated session
    SPA->>API: PATCH /api/v1/workspaces/{id}/activate
    API->>DB: verify active membership, switch context
    SPA->>API: POST /api/v1/auth/logout
    API->>DB: delete session, clear cookie
```

**Frontend consequences:** delete `demoUsers.ts` and the mock `SessionContext` flag; `SessionContext` becomes a real `/auth/me` provider; the top-bar "Demo role (not enforced)" switcher is removed (role comes from membership); UI guards remain a UX nicety only.

### 5.3 Authorization pipeline

```
Route middleware: auth:sanctum + verified + workspace.resolve
      ↓
FormRequest validation (mass-assignment safe)
      ↓
Policy check (model + ability) → requires permission key
      ↓
Service transaction (verdict + snapshot + audit)
      ↓
Eloquent Resource (safe JSON, no internal ids/secrets)
```

`Gate::before` is **not** used to grant Admin blanket access; Admin is a normal role whose permission set happens to include everything. This keeps per-workspace roles honest.

---

## 6. ERD 3 — Role-based access control

```mermaid
erDiagram
    USERS ||--o{ WORKSPACE_MEMBERS : "holds"
    WORKSPACES ||--o{ WORKSPACE_MEMBERS : "includes"
    ROLES ||--o{ WORKSPACE_MEMBERS : "assigns"
    ROLES ||--o{ PERMISSION_ROLE : "has"
    PERMISSIONS ||--o{ PERMISSION_ROLE : "belongs to"
    ASSESSMENTS ||--o{ ASSESSMENT_ASSIGNMENTS : "limits"
    USERS ||--o{ ASSESSMENT_ASSIGNMENTS : "receives"
    ROLES ||--o{ ASSESSMENT_ASSIGNMENTS : "grants"

    USERS {
        ulid id PK
        string name
        string email UK
        string status
    }

    WORKSPACES {
        ulid id PK
        string name
        string slug UK
    }

    WORKSPACE_MEMBERS {
        ulid id PK
        ulid workspace_id FK
        ulid user_id FK
        ulid role_id FK
        string status
        ulid invited_by FK
        datetime invited_at
        datetime joined_at
        datetime last_seen_at
        datetime created_at
        datetime updated_at
    }

    ROLES {
        ulid id PK
        string key UK
        string name
        string description
        smallint level
        boolean is_system
        datetime created_at
        datetime updated_at
    }

    PERMISSIONS {
        ulid id PK
        string key UK
        string name
        string group
        string description
        datetime created_at
        datetime updated_at
    }

    PERMISSION_ROLE {
        ulid role_id FK
        ulid permission_id FK
    }

    ASSESSMENT_ASSIGNMENTS {
        ulid id PK
        ulid assessment_id FK
        ulid user_id FK
        ulid role_id FK
        ulid assigned_by FK
        datetime created_at
        datetime updated_at
    }
```

### 6.1 Membership and role resolution

- **`workspace_members`** is the authorization root: a user can only read/write data in workspaces where they have an `active` membership.
- **`roles.level`** (`admin = 100`, `assessor = 50`, `viewer = 10`) is only for coarse checks and UI grouping. **Permissions are the source of truth.**
- **`assessment_assignments`** is the optional fine-grained layer: a Viewer can be granted read access to one assessment, or an Assessor can be made lead of a subset. When a user has both a workspace role and an assessment role, the **union** of permissions applies, still bounded by workspace membership.
- **Last-admin rule:** a workspace must always keep at least one `active` member whose role includes `members.update_role`; demoting/removing the last Admin is rejected.
- **Invitations** carry the target `role_id`; accepting creates the membership with that role.

### 6.2 System roles (seed data)

| Role | Key | Level | Intent |
|---|---|---|---|
| Admin | `admin` | 100 | Full control, including members, roles, settings, integrations, data purge |
| Assessor | `assessor` | 50 | Runs assessments/scans, records findings, verifies, remediates, generates reports |
| Viewer | `viewer` | 10 | Read-only access to assessments, findings, scans, reports, activity |

### 6.3 Permission catalog and matrix

`✓` = granted, `—` = denied.

| Permission | Admin | Assessor | Viewer | Notes |
|---|:---:|:---:|:---:|---|
| `workspace.view` | ✓ | ✓ | ✓ | |
| `workspace.update` | ✓ | — | — | name, slug, timezone |
| `workspace.delete` | ✓ | — | — | soft delete + purge policy |
| `members.view` | ✓ | ✓ | ✓ | |
| `members.invite` | ✓ | — | — | |
| `members.update_role` | ✓ | — | — | last-admin rule applies |
| `members.remove` | ✓ | — | — | |
| `roles.view` | ✓ | ✓ | ✓ | |
| `roles.manage` | ✓ | — | — | custom roles |
| `settings.view` | ✓ | ✓ | — | secrets always masked |
| `settings.update` | ✓ | — | — | |
| `integrations.view` | ✓ | ✓ | — | health only |
| `integrations.manage` | ✓ | — | — | ZAP/Nmap/Burp/Nuclei/AI |
| `audit.view` | ✓ | ✓ | ✓ | read-only activity log |
| `data.export` | ✓ | ✓ | — | full workspace backup |
| `data.import` | ✓ | — | — | destructive |
| `data.purge` | ✓ | — | — | destructive |
| `assessments.view` | ✓ | ✓ | ✓ | |
| `assessments.create` | ✓ | ✓ | — | |
| `assessments.update` | ✓ | ✓ | — | |
| `assessments.delete` | ✓ | ✓ | — | soft delete |
| `targets.view` | ✓ | ✓ | ✓ | |
| `targets.create` | ✓ | ✓ | — | |
| `targets.update` | ✓ | ✓ | — | |
| `targets.delete` | ✓ | ✓ | — | |
| `scans.view` | ✓ | ✓ | ✓ | |
| `scans.run` | ✓ | ✓ | — | still requires target authorization gate |
| `scans.delete` | ✓ | ✓ | — | never deletes `scan_artifacts` audit copy |
| `recon.view` | ✓ | ✓ | ✓ | |
| `recon.import` | ✓ | ✓ | — | ZAP/Nmap imports |
| `recon.delete` | ✓ | ✓ | — | |
| `findings.view` | ✓ | ✓ | ✓ | |
| `findings.create` | ✓ | ✓ | — | manual "Assessor test" finding |
| `findings.update` | ✓ | ✓ | — | |
| `findings.delete` | ✓ | ✓ | — | |
| `findings.verify` | ✓ | ✓ | — | confirm / reject / reset — **human only** |
| `findings.remediate` | ✓ | ✓ | — | owner, due date, status |
| `findings.mark_fixed` | ✓ | ✓ | — | requires `retest_note`; Assessor+ only |
| `ai.run` | ✓ | ✓ | — | writes advisory `ai_analyses` only |
| `checklists.view` | ✓ | ✓ | ✓ | |
| `checklists.manage` | ✓ | ✓ | — | |
| `reports.view` | ✓ | ✓ | ✓ | |
| `reports.generate` | ✓ | ✓ | — | |
| `reports.export` | ✓ | ✓ | ✓ | read-only download |

> `settings.*` covers **workspace-level** configuration (AI/tool keys, retention). Personal profile, password, and UI preferences require only an authenticated user and are not workspace permissions. Likewise `data.export` is a full-workspace backup, distinct from exporting one report.

### 6.4 Authorization rules that must survive implementation

1. **Viewer cannot mutate anything.** Enforced by the absence of write permissions, not by the UI.
2. **Marking Fixed** requires `findings.mark_fixed` **and** a non-empty `retest_note`, inside one transaction that flips `remediations.status = 'fixed'`, inserts a `score_snapshot`, and appends `activity_logs`.
3. **Rejecting** requires `findings.verify` **and** a note; the CHECK/validation rejects an empty note.
4. **AI cannot verify.** The AI worker/service has only `ai.run` (or a dedicated internal ability) and writes only `ai_analyses`. It never receives `findings.verify` or the ability to update `findings.status`.
5. **Scans** require `scans.run` **and** the target authorization gate in §4.3; a Viewer or an out-of-scope target gets `403`.
6. **Tenant isolation:** every query is scoped by the resolved workspace; a valid membership is required before any model is loaded. Cross-workspace ids return `404`, not `403` (avoid existence leaks).
7. **Audit:** every state-changing action appends `activity_logs` with actor, subject, and before/after properties.

---

## 7. Cross-cutting database rules

### 7.1 Key constraints and indexes

| Table | Constraint / index |
|---|---|
| `workspaces` | `UNIQUE(slug)` |
| `assessments` | `UNIQUE(workspace_id, reference)` · `INDEX(workspace_id, status, created_at)` |
| `targets` | `INDEX(assessment_id)` · `CHECK(valid_until >= valid_from)` |
| `target_scopes` | `INDEX(target_id, kind, is_exclusion)` |
| `scans` | `INDEX(workspace_id, status, created_at)` · `INDEX(assessment_id, created_at)` · `INDEX(target_id)` |
| `scan_artifacts` | `INDEX(scan_id, kind)` · `UNIQUE(scan_id, kind, path)` |
| `findings` | `UNIQUE(assessment_id, reference)` · `UNIQUE(assessment_id, source, source_key)` · `INDEX(assessment_id, status, severity)` · `INDEX(workspace_id, severity, status)` · `INDEX(scan_id)` |
| `finding_verdicts` | `INDEX(finding_id, decided_at)` |
| `remediations` | `UNIQUE(finding_id)` · `CHECK(status <> 'fixed' OR (retest_note IS NOT NULL AND fixed_at IS NOT NULL))` |
| `ai_analyses` | `INDEX(finding_id, kind, generated_at)` |
| `checklist_items` | `UNIQUE(checklist_id, position)` |
| `score_snapshots` | `INDEX(assessment_id, recorded_at)` · `CHECK(score BETWEEN 0 AND 100)` |
| `reports` | `INDEX(assessment_id, generated_at)` |
| `activity_logs` | `INDEX(workspace_id, created_at)` · `INDEX(subject_type, subject_id)` · `INDEX(actor_id, created_at)` |
| `settings` | `UNIQUE(workspace_id, group, key)`. App-level rows (`workspace_id = NULL`) need an application-side uniqueness guard because SQL treats `NULL`s as distinct |
| `integrations` | `UNIQUE(workspace_id, provider)` |
| `workspace_members` | `UNIQUE(workspace_id, user_id)` · `INDEX(user_id, status)` |
| `workspace_invitations` | `UNIQUE(token_hash)` · `INDEX(workspace_id, email)` |
| `permission_role` | `PRIMARY KEY(role_id, permission_id)` |
| `assessment_assignments` | `UNIQUE(assessment_id, user_id)` |
| `auth_events` | `INDEX(email, created_at)` · `INDEX(user_id, created_at)` · `INDEX(event, created_at)` |

### 7.2 Optional hardening: composite tenant FKs

To make cross-tenant links impossible at the DB level:

```sql
ALTER TABLE assessments ADD UNIQUE KEY uq_assessments_tenant (workspace_id, id);
-- then children reference (workspace_id, assessment_id) → assessments (workspace_id, id)
```

This requires composite unique keys and composite FKs on `targets`, `scans`, and `findings`. It is recommended once the service layer is stable; the ERD works with plain FKs first.

### 7.3 Deletion, retention, immutability

| Data | Rule |
|---|---|
| Assessments/targets/findings/checklists | Soft delete (`deleted_at`); restorable by Admin |
| Scans + artifacts | Not soft-deleted silently; deleting a scan hides it but keeps artifacts for audit until an explicit Admin purge |
| Verdicts, score snapshots, activity logs, auth events | Append-only, never updated or deleted by the app |
| Raw scanner output | Write-once; hash recorded; app never rewrites a file |
| Reports | `payload` is an immutable snapshot; regenerating creates a new report row |
| Workspace deletion | Soft delete; a separate Admin-only purge job removes files and rows after a retention window |

### 7.4 Framework tables (not domain entities)

Standard Laravel tables also live in the same database:

- `sessions` (auth), `password_reset_tokens`, `personal_access_tokens`
- `jobs`, `job_batches`, `failed_jobs` (queued ZAP/Nmap/Burp/Nuclei scans)
- `cache`, `cache_locks` (scan throttles, lockouts)

---

## 8. API surface implied by the model

```text
POST   /api/v1/auth/login
POST   /api/v1/auth/logout
GET    /api/v1/auth/me
POST   /api/v1/auth/forgot-password
POST   /api/v1/auth/reset-password

GET    /api/v1/workspaces
PATCH  /api/v1/workspaces/{workspace}/activate
GET    /api/v1/workspaces/{workspace}/members
POST   /api/v1/workspaces/{workspace}/invitations
PATCH  /api/v1/workspaces/{workspace}/members/{member}/role

GET    /api/v1/assessments
POST   /api/v1/assessments
GET    /api/v1/assessments/{assessment}
PATCH  /api/v1/assessments/{assessment}
DELETE /api/v1/assessments/{assessment}

GET    /api/v1/assessments/{assessment}/targets
POST   /api/v1/targets
PATCH  /api/v1/targets/{target}

GET    /api/v1/assessments/{assessment}/scans
POST   /api/v1/assessments/{assessment}/scans
GET    /api/v1/scans/{scan}
GET    /api/v1/scans/{scan}/report

GET    /api/v1/assessments/{assessment}/findings
POST   /api/v1/assessments/{assessment}/findings
GET    /api/v1/findings/{finding}
POST   /api/v1/findings/{finding}/verdicts
POST   /api/v1/findings/{finding}/remediation
POST   /api/v1/findings/{finding}/ai-analyses

GET    /api/v1/assessments/{assessment}/checklists
GET    /api/v1/assessments/{assessment}/recon
GET    /api/v1/assessments/{assessment}/score-snapshots
GET    /api/v1/assessments/{assessment}/reports
POST   /api/v1/assessments/{assessment}/reports
GET    /api/v1/workspaces/{workspace}/activity
```

Existing scan routes stay, extended with `workspace_id` scoping and `auth:sanctum`.

---

## 9. Implementation order (approval gates)

### Phase 1 — Database
1. Framework tables (`users` modified, `sessions`, `password_reset_tokens`, `personal_access_tokens`, `cache`, `jobs`, `failed_jobs`).
2. RBAC tables → seed roles/permissions/matrix.
3. Workspaces, members, invitations.
4. Assessments, targets, target scopes.
5. Scans, artifacts, recon.
6. Findings, verdicts, remediations.
7. AI analyses, checklists, snapshots.
8. Reports, activity logs, settings, integrations.
9. Factories + seeders (roles, permissions, admin user, optional demo workspace).
10. Feature tests for constraints (unique dedupe key, rejected-note CHECK, fixed-note CHECK, score bounds, tenant isolation).

> **Implemented in this phase:** user/session framework tables, domain and RBAC migrations, enums, models, factories, seeders, and constraint tests. `personal_access_tokens` arrives with Sanctum in Phase 2. The repository's current dev/test driver is SQLite; the migrations are MySQL 8 compatible and add the MySQL-only CHECK constraints when the driver is MySQL. Business invariants (rejected note, fixed retest note, score bounds, validity window, CVSS range, AI never verified) are also enforced by model guards so they are tested on SQLite.

### Phase 2 — Auth
1. Sanctum install/config, stateful domains, CSRF.
2. Login/logout/me, rate limiting, `auth_events`, session hardening.
3. Password reset + password history.
4. Workspace invitations/acceptance.
5. Optional MFA.
6. Remove `demoUsers.ts` and the mock session; wire the SPA to `/auth/*`.

> **Implemented in this phase:** Sanctum 4.5 SPA cookie auth (`statefulApi`, CSRF cookie, no browser tokens); login/logout/me/profile/password/workspace-switch endpoints; account statuses (`active`, `invited`, `suspended`, `deactivated`) with the `active` middleware; login (5/min email+IP, 20/min IP), reset (3/min), and invitation (10/min) throttles; append-only `auth_events`; password policy (8 local/test, 12 + mixed/numbers/symbols/uncompromised in production), last-5 history, Argon2id outside tests; workspace invitation accept/create flow; invite/preview SPA pages; demo login and role switcher removed. MFA remains deferred. `personal_access_tokens` uses ULIDs for tokenable models but keeps a bigint primary key.

### Phase 3 — RBAC
1. `workspace.resolve` middleware + membership guard.
2. Model Policies using permission keys.
3. `/auth/me` returns the effective permission set.
4. UI: remove the demo role switcher; hide/disable by permission (server still enforces).
5. Activity logging on every state change.
6. Feature tests: Viewer 403s, Assessor can verify/remediate/mark-fixed, AI cannot verify, last-admin protection.

> **Implemented in this phase:** `workspace.resolve` + `permission` middleware backed by active `workspace_members`; route permissions for scan health/view/run, scan reports, invitations, and member management; `WorkspacePolicy` / `WorkspaceMemberPolicy`; admin-only role changes and removals with the last-active-Admin rule; workspace-scoped scan jobs and report access; append-only `activity_logs` for invitations, joins, member role changes/removals, and scan starts; `WorkspaceMemberResource`; UI write controls derive from `/auth/me` permissions instead of the role name. Viewer/Assessor/Admin route tests and tenant-isolation tests cover the current API. Findings/verdicts/remediation/AI APIs do not exist yet, so their policies remain pending with the `localStorage` migration.

---

## 10. Deliberately not included (yet)

- Billing/subscriptions, SSO/OIDC/SAML, SCIM — out of scope for this app.
- Per-assessment custom severity weights — add `scoring_profiles` only if the product asks for it.
- Object storage for artifacts — the design supports `disk` + `path`, so S3/R2 is a config change.
- Real-time notifications/websockets — `notifications` covers the current top-bar needs.

---

## 11. Approval checklist

- [ ] MySQL + InnoDB + ULID PKs accepted
- [ ] Workspace = tenant accepted
- [ ] Roles live on workspace membership accepted
- [ ] Sanctum SPA cookie auth accepted (no JWT/localStorage)
- [ ] RBAC permissions table + matrix accepted
- [ ] AI advisory separation accepted
- [ ] Composite tenant FKs added now or later?
- [ ] MFA in Phase 2 or deferred?
