# Contributing to GAUGE

Thanks for taking the time to contribute. This guide covers how to propose a change, set up the project locally, verify your work, and follow the project's safety and code conventions. The rest of this file is the full project reference carried over from the original `README.md`.

## Before you start

- Open an issue or start a discussion before large changes (new scanner, schema change, auth/workspace changes) so the approach can be agreed on first.
- Never commit real credentials, API keys, `.env` files, or scan artifacts. Use the checked-in `.env.example` files as templates.
- Only point scanners at systems you are explicitly authorized to test. The repository URL is not authorization to scan.

## Reporting issues

Include:

1. What you expected to happen and what actually happened.
2. Steps to reproduce (screens, tabs, scanner used, sample output if relevant).
3. Environment: OS, Node version, PHP version, and whether you run frontend only, backend only, or Docker Compose.
4. Relevant logs (`backend/storage/logs/laravel.log`, browser console) with secrets redacted.

## Development setup

```powershell
# Frontend (React 19 + Vite + TypeScript)
cd frontend
npm install
npm run dev

# Backend (Laravel 13, PHP 8.4)
cd backend
composer install
Copy-Item .env.example .env
php artisan key:generate
php artisan serve
```

Optional scanners (only needed for live scanning — manual import always works offline): OWASP ZAP 2.17.1 Core, Nmap, Nuclei, SSLyze. See [Running the backend](#running-the-backend-owasp-zap--nmap--nuclei--sslyze-live-scanning) below.

## Branches and commits

- Branch off `main` (for example `feat/sslyze-ui`, `fix/zap-parser`, `chore/docs`).
- Keep pull requests focused on one change.
- Write commits in `type: short summary` form, e.g. `feat: add nuclei live scan dialog`, `fix: reject expired authorization window`.
- Rebase or merge `main` before requesting review; resolve conflicts locally.

## Pull request checklist

- [ ] `cd frontend && npm run build` passes (TypeScript + Vite).
- [ ] `cd frontend && npm test` passes (Vitest).
- [ ] `cd backend && php artisan test --compact` passes.
- [ ] `cd backend && vendor/bin/pint --dirty --format agent` is clean for touched PHP files.
- [ ] New behavior has tests (frontend `*.test.ts(x)` or backend `tests/Feature/*`).
- [ ] No secrets, `.env` files, generated scan artifacts, or `backend/storage` contents are staged.
- [ ] UI changes follow the design system (black + violet, flat, thin borders, single posture gauge).
- [ ] Scanner changes preserve the [core rules](#core-rules): human verdict required, raw output untouched, authorization window enforced, bounded flags/timeouts.

## Code conventions

- **Frontend:** plain CSS with the existing tokens in `frontend/src/styles/tokens.css`; TypeScript everywhere; state changes go through `AppStore` and the repository layer, not ad-hoc `localStorage` calls.
- **Backend:** Laravel conventions (Form Requests, API Resources, Policies, Services). Authorization checks happen server-side, never only in the UI.
- **Parsers:** import functions must map into Pending findings only, de-duplicate as documented in [Import formats](#import-formats), and never mutate raw scanner output.
- **Safety:** do not widen scanner flags, add arbitrary target/flag passthrough, or bypass scope/authorization validation. Private/loopback access stays behind explicit `*_ALLOW_PRIVATE` opt-ins for development only.
- **AI:** AI output is advisory only and must stay labelled *not verified*. It must never change a finding status or the posture score.

## Where to put things

| Change | Location |
|---|---|
| Frontend screen | `frontend/src/app/pages/` (+ route metadata in `routeMeta.ts`) |
| Shared UI component | `frontend/src/app/components/` |
| Scanner parser / API client | `frontend/src/data/parsers.ts`, `frontend/src/lib/scannerApi.ts` |
| Backend endpoint | `backend/routes/api.php`, `backend/app/Http/Controllers/Api/V1/` |
| Scanner runner / validation | `backend/app/Services/Scanning/`, `backend/app/Console/Commands/` |
| Schema change | New migration in `backend/database/migrations/` |
| Tests | `frontend/src/**/*.test.ts(x)`, `backend/tests/Feature/` |

---

## Project reference

# RM Woodworks: GAUGE

GAUGE is an AI-assisted security assessment platform for the RM Woodworks ERP inventory application.

The repository is a monorepo with two applications:

- `backend/` — Laravel REST API (PHP) + server-side OWASP ZAP, Nmap, Nuclei, and SSLyze scanning.
- `frontend/` — React single-page application (Vite + TypeScript).

> **Status:** the frontend ships a complete in-app prototype under `/app/*` that starts empty and holds **real data** once you import scanner output or record findings manually. There is no simulated scanning and no demo findings. The AI assessor is an **optional, configurable integration** (disabled until you set the env vars in `frontend/.env`); when unconfigured the UI says so and never fakes a response. The landing page (`/`) and sign-in (`/login`) are static previews. The Laravel backend exposes API endpoints and runs server-side OWASP ZAP, Nmap, Nuclei, and SSLyze scans. **Burp Suite** is designed and documented (see [Planned scanners](#planned-scanners-burp-suite)) but is **not implemented in code yet**.

---

## Tech stack

| Layer | Technology | Purpose |
|---|---|---|
| Frontend | React 19 + Vite + TypeScript | Assessments, scanners, findings, verification, reports |
| Backend | Laravel (PHP 8.4) | REST API, validation, tool/AI orchestration |
| Database | SQLite | Targets, scans, findings, AI analysis, verifications, reports |
| Tool 1 | Nmap | Host, port, and service discovery |
| Tool 2 | OWASP ZAP | Web application scanning / ZAP JSON import |
| Tool 3 (planned) | Burp Suite Professional | REST API scanning / Burp XML import |
| Tool 4 | Nuclei | Safe template scanning / Nuclei JSONL import |
| Tool 5 | SSLyze | TLS configuration and certificate scanning / SSLyze JSON import |
| AI | Gemini API (server-side) | Interpretation, remediation, risk prioritization |
| Deployment | Docker / Render | Hosting and demo environment |

Plain CSS is the default styling approach. TypeScript is the recommended frontend language.

## Design system

The GAUGE app uses one color theme: black + violet, flat, with thin borders and a small radius. There is exactly one dial (the posture gauge).

| Color token | Value | Role |
|---|---|---|
| `--bg` | `#09080D` | Page background, inputs |
| `--surface` | `#171421` | Panels, cards, code blocks |
| `--accent` | `#A78BFA` | Primary buttons, links, gauge, focus |
| `--text` | `#F4F2FA` | Primary text |
| `--text-2` | `#ADA8C0` | Body text |
| `--medium` | `#FDE047` | Medium severity, Pending labels only |

| Typeface | Role |
|---|---|
| Space Grotesk | Interface copy, labels, controls, headings |
| JetBrains Mono | Technical labels, readouts, and metadata |

The visual language is a precision measuring instrument: gauge ticks, calibration marks, a near-black surface, and a violet accent.

---

## Frontend structure (`frontend/src/`)

```text
src/
├── App.tsx                    # Provider tree + router (public + /app routes)
├── main.tsx                   # React root + global styles
├── types.ts                   # All domain types (no sample data anywhere)
├── auth/SessionContext.tsx    # Mock session flag (no real auth yet)
├── store/AppStore.tsx         # Single central store (all app state)
├── data/
│   ├── repository.ts          # Persistence layer (localStorage; swappable for /api/v1)
│   └── parsers.ts             # ZAP JSON + Nmap XML + Nuclei JSONL + SSLyze JSON parsers (native JSON.parse/DOMParser)
├── lib/
│   ├── ai.ts                  # Optional AI assessor (interpretation + remediation)
│   ├── scannerApi.ts          # Typed client for /api/v1 ZAP + Nmap + Nuclei + SSLyze scan endpoints
│   ├── scoring.ts             # Score = 100 − weights of Confirmed (not Fixed) findings
│   └── time.ts                # Local date/time helpers
├── app/
│   ├── AppShell.tsx           # Sidebar + top bar + content shell
│   ├── Sidebar.tsx            # Flat nav + assessment selector
│   ├── TopBar.tsx             # Search, notifications, demo role switcher
│   ├── routeMeta.ts           # Route title/breadcrumb metadata
│   ├── components/            # PageHeader, DataTable, FilterBar, badges, dialogs, LiveScanDialog, LiveNmapDialog, LiveNucleiDialog, LiveSslyzeDialog, …
│   └── pages/                 # Overview, Assessments, Scanners, Findings, Verification, Reports, Settings
├── components/                # Logo, PostureGauge + landing-page components
├── pages/                     # Landing + Login (static previews)
└── styles/                    # tokens.css, global.css, app.css, landing/header/login/gauge css
```

### Navigation

The in-app menu is a single flat list: **Overview, Assessments, Scanners, Findings, Verification, Reports, Settings**.

- **Overview** — first-run checklist, posture gauge (the only dial), counters, severity/status/source breakdown, real score history (with table views), recent findings and activity.
- **Assessments** — create/edit/delete assessments; the detail page holds tabs for **Summary, Scope, Recon, Scans, Checklists, Findings, Reports**.
- **Scanners** — the home for **OWASP ZAP**, **Nmap**, **Nuclei**, and **SSLyze**: import (drag-and-drop or file picker, with a preview + confirm step), live scanning, scan history, and preserved raw output. OWASP ZAP and Nmap occupy row 1 of the two-column tool grid; Nuclei and SSLyze occupy row 2.
- **Findings** — filters/search/sort (persisted in the URL), two-column detail, human verdict, AI slot (always "not verified"), remediation for confirmed findings, manual "Add finding".
- **Verification** — one-at-a-time pending queue with skip/undo.
- **Reports** — 11-section picker, confirmed/pending/rejected separation, print to PDF, download JSON.
- **Settings** — tabs for Profile, Preferences, Activity log, and Data (export/import/clear).

### Where the old pages moved

| Old page | New home |
|---|---|
| Analytics | Overview (score history + breakdown charts with table views) |
| Targets & Scope | Assessment detail → **Scope** tab |
| Reconnaissance | Assessment detail → **Recon** tab |
| Scans | **Scanners** page (scan history + imports) |
| Checklists | Assessment detail → **Checklists** tab |
| AI Analysis | Finding detail → "AI · not verified" section |
| Remediation | Finding detail (confirmed findings) + Reports |
| Activity Log | Settings → **Activity log** tab |
| Users | Removed (was simulated) |
| Testing Tools | **Scanners** page (ZAP + Nmap status) |

All old `/app/*` routes redirect to their new home; unknown `/app/*` routes show a real 404 inside the shell.

---

## Core rules

- **AI never sets a finding to Confirmed.** Only a human verdict changes status and score.
- **Score = 100 − weights of findings that are Confirmed and not Fixed** (see `lib/scoring.ts` — single config).
- **Rejecting requires a note.** Marking Fixed requires a retest note and an Assessor/Admin role.
- **Raw scanner output is preserved untouched**, and parsed data is stored separately from it.
- **Scans are only allowed** against targets with an authorization reference inside a valid date window.
- **SSLyze live scans** run only the fixed SSLyze 7 TLS scan flags (`--certinfo`, `--sslv2`, `--sslv3`, `--tlsv1`, `--tlsv1_1`, `--tlsv1_2`, `--tlsv1_3`, `--compression`, `--early_data`, `--openssl_ccs`, `--heartbleed`, `--robot`, `--reneg`, `--resum`, `--fallback`, `--supported_groups`) against one authorized `host:port` target. Only the scheme, host, and port are used; paths, queries, fragments, credentials, extra targets, and arbitrary SSLyze flags are never passed to the scanner. Private/loopback/reserved targets are blocked unless `SSLYZE_ALLOW_PRIVATE=true` (development only). Each scan has a bounded timeout and a single-scan `.sslyze.lock`, and reports are preserved only when the scan completed and the JSON validated. The browser never runs SSLyze; manual SSLyze JSON import works without it installed.
- **No real keys, no password storage, no tool credentials** in the frontend. The AI key is optional and local-demo only; use the backend proxy mode for anything real.

---

## Repository layer

Because the workspace persists in the browser today, the frontend talks to a small repository (`src/data/repository.ts`) behind a clean async interface shaped to match the planned `/api/v1/*` endpoints:

```text
POST   /api/v1/scans/import/zap   → import ZAP JSON
GET    /api/v1/scans              → scan history
GET    /api/v1/findings           → findings list
POST   /api/v1/findings/{id}/verify  → human verdict
GET    /api/v1/reports            → reports
GET    /api/v1/targets            → targets/scope
```

It is backed by `localStorage` today; swapping it for real HTTP calls should not require any UI changes.

### Import formats

- **OWASP ZAP** — traditional JSON (`site[].alerts[]`). `riskcode` 3/2/1/0 maps to High/Medium/Low/Informational (ZAP has no Critical). One finding per alert, evidence built from instances, ZAP `confidencedesc`, `reference` and `solution` preserved (the solution is the scanner's, not AI). Re-imports de-duplicate on `pluginid + endpoint` within an assessment.
- **Nmap** — XML (`-oX`): hosts, hostnames, ports, services. Fills the Recon tabs (Hosts, Ports & Services, DNS). Optional "create informational findings from open ports and exposed versions" (off by default).
- **Burp Suite** *(planned)* — XML export (`<issues><issue>…`). Severities `High`/`Medium`/`Low`/`Information` map to GAUGE severities; request/response evidence is truncated and base64-decoded only when flagged. De-duplicates on `source + type + host + path`, and always creates **Pending** findings.
- **Nuclei** — JSONL or JSON array (`nuclei -u <authorized URL> -jsonl -o report.jsonl`). Maps severities (`critical`, `high`, `medium`, `low`, `info`, `unknown`) to GAUGE severities, de-duplicates on `source + template-id + matched-at` within an assessment, creates **Pending** findings only, preserves the raw JSONL byte-for-byte on the scan, and leaves recon untouched.
- **SSLyze** — JSON (`sslyze --json_out report.json --certinfo --sslv2 --sslv3 --tlsv1 --tlsv1_1 --tlsv1_2 --tlsv1_3 --compression --early_data --openssl_ccs --heartbleed --robot --reneg --resum --fallback --supported_groups <authorized host>:<port>`). Reads completed `server_scan_results` entries and maps TLS configuration and certificate issues — certificate validation failures and hostname mismatches, SSL 2.0/3.0, TLS 1.0/1.1, weak cipher suites, TLS compression, Heartbleed, ROBOT, and OpenSSL CCS injection — to stable rule IDs. Targets are reduced to `host:port` (default port 443 for HTTPS, 80 for HTTP; bracketed IPv6), de-duplication uses `source + rule ID + endpoint`, findings are **Pending** with a default TLS remediation, evidence is plain text capped at 4 KiB, raw JSON is preserved byte-for-byte, and recon is untouched. A valid completed scan with zero findings is recorded honestly as a zero-result scan. Manual import works offline without SSLyze installed.

### Planned scanners (Burp Suite)

Burp Suite follows the same architecture, safety model, persistence, and API style as ZAP, Nmap, and Nuclei, but **only its implementation guide exists today** — no backend routes, frontend card, parser, or env vars are implemented yet.

| Scanner | Guide | Import | Live scanning |
|---|---|---|---|
| Burp Suite Professional | [`BURP-DEV-SYSTEM-GUIDE.md`](BURP-DEV-SYSTEM-GUIDE.md) | Manual Burp XML (always available) | Burp Professional REST API (`BURP_API_URL` + server-side `BURP_API_KEY`) |

When implemented, Burp Suite sits before Nuclei in the Scanners tool grid, keeping the order **OWASP ZAP, Nmap, Burp Suite, Nuclei, SSLyze**.

#### Burp Suite (planned)

- **Burp Suite Professional is required for live scanning.** Community Edition has no REST API and cannot run automated scans. GAUGE never bundles, launches, or licenses Burp.
- Live mode talks to an already-running Burp Professional instance with **Settings → Suite → REST API** enabled. The API key stays server-side (`BURP_API_KEY`) and is never returned to the browser.
- Only two allow-listed profiles: `crawl` (named configuration **Crawl only**, the safe default) and `audit` (**Audit checks - light active**). `audit` requires both `BURP_ALLOW_ACTIVE=true` and an explicit active-scan confirmation; arbitrary configuration names or blobs are rejected.
- Collaborator, proxies, credentials, custom headers, and extra URLs are never accepted. Private targets stay blocked unless `BURP_ALLOW_PRIVATE=true`.
- Planned backend artifacts: `request.json`, `status.json`, `report.xml`, `burp.log` under `backend/storage/app/scans/{id}`.
- Planned routes: `GET /api/v1/burp/health`, `POST /api/v1/burp/scans`, `GET /api/v1/burp/scans/{id}`, `GET /api/v1/burp/scans/{id}/report`.
- Planned env vars: `BURP_API_URL`, `BURP_API_KEY`, `BURP_CRAWL_CONFIGURATION`, `BURP_AUDIT_CONFIGURATION`, `BURP_SCAN_TIMEOUT`, `BURP_POLL_INTERVAL`, `BURP_MAX_LOG_LINES`, `BURP_ALLOW_PRIVATE`, `BURP_ALLOW_ACTIVE`.

### AI assessor (optional)

`src/lib/ai.ts` is the single AI integration point. It supports two modes:

| Mode | Env vars | Use |
|---|---|---|
| Backend proxy (recommended) | `VITE_AI_ENDPOINT` + `VITE_AI_PROVIDER` (+ optional `VITE_AI_MODEL`) | The Laravel endpoint `POST /api/v1/ai/analyze` holds the provider key and calls the provider server-side. No key in the browser. |
| Direct browser call | `VITE_AI_PROVIDER` + a per-provider `VITE_*_API_KEY` (+ optional `VITE_AI_MODEL`/`VITE_AI_BASE_URL`) | Local demo only — the key is visible to the browser. |

Supported providers: `gemini`, `groq`, `openrouter`, `openai`, `deepseek` (all but Gemini are OpenAI-compatible).

- **Backend proxy**: set the provider key(s) in `backend/.env` (`GEMINI_API_KEY`, `GROQ_API_KEY`, `OPENROUTER_API_KEY`, …) and point the frontend at `VITE_AI_ENDPOINT=/api/v1/ai/analyze`. This is the production-safe mode.
- **Direct mode**: copy `frontend/.env.example` to `frontend/.env`, set `VITE_AI_PROVIDER`, and paste the matching `VITE_*_API_KEY`. All keys may be stored at once; switch providers in the app (**Settings → Preferences → AI assessor**, or the dropdown in the AI panel) without rebuilding.

When neither mode is configured, the AI buttons are disabled and the UI states that AI is not configured.

Two advisory actions are available from a finding: **AI interpretation** (explanation, technical meaning, impact, checks to perform, limitations) and **AI remediation** (actions, approach, priority and reason, post-fix checks). Both are always labeled *not verified*; neither changes a finding's status or the posture score.

### Try the OWASP ZAP workflow

1. Create an assessment (`/app/assessments`).
2. Open **Scanners** → **Import ZAP report** → **Load sample ZAP report** (a clearly labeled synthetic fixture), or choose your own ZAP traditional JSON export.
3. Confirm the preview → **Import**.
4. Open **Findings**, select an imported finding, then **Run AI analysis** / **Suggest remediation** (if AI is configured).
5. Open **Verification** and mark it **Confirmed** or **Rejected** (rejecting needs a note). Only that human verdict changes the score.
6. Return to **Overview** to see the counters, severity distribution and score history update.

---

## Running the frontend

```powershell
cd frontend
npm install
npm run dev      # start Vite
npm run build    # tsc + vite build
npm test         # vitest
```

## Running the backend (OWASP ZAP + Nmap + Nuclei + SSLyze live scanning)

The Laravel backend (`backend/`, PHP 8.4, Laravel 13) exposes `/api/v1/*`. No database is required for scanning: jobs are **file-backed** under `backend/storage/app/scans/{id}` (`request.json`, `status.json`, and tool-specific artifacts: ZAP's `report.json` / `zap.log`, Nmap's `report.xml` / `nmap.log`, Nuclei's `report.jsonl` / `nuclei.log`, or SSLyze's `report.json` / `sslyze.log`). SSLyze temporary work directories live under `backend/storage/app/sslyze-runs/{id}` and are removed after every run; concurrent SSLyze scans are refused via `.sslyze.lock` on the scans disk. Scanning runs **server-side**; the browser never runs ZAP, Nmap, Nuclei, or SSLyze.

### Prerequisites

1. **PHP 8.4** + Composer, with `vendor/` installed in `backend/`.
2. **Java 17+** (Java 23 tested). The runner auto-detects `JAVA_HOME`, a `java` on `PATH`, and common installs; set `JAVA_PATH=C:\Path\To\java.exe` (or `/usr/bin/java`) to override.
3. **OWASP ZAP 2.17.1 Core.** The repo is pre-wired for `backend/tools/zap/ZAP_2.17.1/`, or run the installer:
   ```powershell
   cd backend
   ./scripts/install-zap.ps1        # Windows; downloads + extracts ZAP Core
   ```
   ```bash
   bash scripts/install-zap.sh      # macOS / Linux
   ```
   Or set `ZAP_PATH` to an existing `zap.bat` / `zap.sh`, a ZAP home directory, or a command on `PATH`.
   `backend/tools/`, generated scans, and per-scan ZAP homes are git-ignored.

4. **Nmap.** Live Nmap scanning uses host/port discovery only. Install Nmap and make `nmap` / `nmap.exe` available on `PATH`, or set `NMAP_PATH` to the executable. On Windows, some scan types need Npcap or elevated privileges; the default scan is unprivileged. Manual **Import Nmap XML** still works when Nmap is not installed.

5. **Nuclei.** Install Nuclei and make `nuclei` / `nuclei.exe` available on `PATH`, or set `NUCLEI_PATH`. Template installation and updates are an administrator step (`nuclei -update-templates`), never performed during a scan (scans always pass `-disable-update-check`). The implementation uses a fixed safe non-DAST tag allow-list (`cve,exposure,misconfig,tech`) with `-no-interactsh` and `-disable-redirects` (no `-dast`, `-fuzz`, `-headless`, `-code`, `-file`, brute-force/default-login, or OAST templates). Manual **Import Nuclei JSONL** works offline without Nuclei installed.

6. **SSLyze.** SSLyze is a CLI Python tool (no GUI or license required). Install it and make `sslyze` / `sslyze.exe` available on `PATH`, or set `SSLYZE_PATH`. SSLyze scans TLS configuration and certificates only; it is not a replacement for ZAP web application scanning or Nuclei template checks. Live scans use the fixed SSLyze 7 TLS scan flags against one authorized `host:port` target (default port 443 for HTTPS, 80 for HTTP). SSLyze 7 removed the legacy `--regular` shortcut, so the backend passes the explicit flags instead. Manual **Import SSLyze JSON** works offline without SSLyze installed.

> Burp Suite Professional (REST API) is a **planned** addition. Its prerequisites, env vars, routes, and artifact layout are documented in [Planned scanners](#planned-scanners-burp-suite); no code or configuration for it exists yet.

### Backend setup

```powershell
cd backend
composer install
Copy-Item .env.example .env        # if needed
php artisan key:generate           # if APP_KEY is empty
php artisan serve                  # http://127.0.0.1:8000
```

`.env` knobs (see `backend/.env.example`):

| Variable | Default | Purpose |
|---|---|---|
| `ZAP_PATH` | auto-detect `backend/tools/zap/ZAP_2.17.1` | `zap.bat` / `zap.sh`, ZAP home, or command name |
| `JAVA_PATH` | auto-detect | Java executable |
| `ZAP_PORT` | `8091` | First port tried; a per-scan free port is chosen (existing ZAP on `8080` is left alone) |
| `ZAP_API_KEY` | `gauge-zap` | Per-scan random API key when left as the default |
| `ZAP_STARTUP_TIMEOUT` / `ZAP_SCAN_TIMEOUT` / `ZAP_ACTIVE_SCAN_TIMEOUT` | `90` / `900` / `1800` | Seconds |
| `ZAP_ALLOW_PRIVATE` | `false` | Allow loopback / private / reserved targets (development only) |
| `ZAP_ALLOW_ACTIVE` | `false` | Enable **Full** (active) scans; baseline scans are spider + passive only |
| `ZAP_KEEP_HOME` | `false` | Keep per-scan ZAP home directories under `backend/storage/app/zap-runs` |
| `NMAP_PATH` | auto-detect `nmap` / `nmap.exe` | Nmap executable |
| `NMAP_TIMEOUT` | `300` | Nmap process timeout in seconds |
| `NMAP_MAX_LOG_LINES` | `300` | Maximum Nmap log lines kept in the status file |
| `NUCLEI_PATH` | auto-detect `nuclei` / `nuclei.exe` | Nuclei executable |
| `NUCLEI_TIMEOUT` | `600` | Nuclei process timeout in seconds |
| `NUCLEI_MAX_LOG_LINES` | `300` | Maximum Nuclei log lines kept in the status file |
| `NUCLEI_TEMPLATES` | _empty_ | Optional administrator-pinned template directory (uses default installed templates when empty) |
| `NUCLEI_ALLOW_PRIVATE` | `false` | Allow Nuclei scans of localhost / private / reserved targets (development only; separate from `ZAP_ALLOW_PRIVATE`) |
| `SSLYZE_PATH` | auto-detect `sslyze` / `sslyze.exe` | SSLyze executable |
| `SSLYZE_TIMEOUT` | `300` | SSLyze process timeout in seconds |
| `SSLYZE_MAX_LOG_LINES` | `300` | Maximum SSLyze log lines kept in the status file |
| `SSLYZE_ALLOW_PRIVATE` | `false` | Allow SSLyze scans of localhost / private / reserved targets (development only; separate from `ZAP_ALLOW_PRIVATE` and `NUCLEI_ALLOW_PRIVATE`) |
| `SCAN_DISPATCH` | `background` | `background` starts `php artisan zap:scan {id}`, `nmap:scan {id}`, `nuclei:scan {id}`, or `sslyze:scan {id}`; `sync` runs inline (tests) |
| `SCAN_DISK` | `scans` | Laravel disk holding scan files |
| `FRONTEND_URL` | `http://localhost:5173` | Extra CORS origin |
| `VITE_API_BASE_URL` (frontend) | _empty_ | API origin; empty uses the Vite `/api` and `/sanctum` proxy |

### Live scan workflow (Scanner page)

1. `cd frontend; npm run dev` (Vite proxies `/api` and `/sanctum` to `http://127.0.0.1:8000`, overridable with `VITE_API_PROXY_TARGET`). Sign in with the seeded admin account (`GAUGE_ADMIN_EMAIL` / `GAUGE_ADMIN_PASSWORD`, default `admin@gauge.com` / `password`).
2. Create an assessment (`/app/assessments`) and add an authorized **target**: `domain`, `url`, `authorized_ips`, `exclusions`, `authorization_reference`, and `valid_from` / `valid_until`. Scope rules apply; out-of-scope, excluded, expired, or unauthorized targets are rejected server-side. Private / loopback / reserved addresses are blocked unless the respective scanner's opt-in is enabled (`ZAP_ALLOW_PRIVATE=true`, `NUCLEI_ALLOW_PRIVATE=true`, or `SSLYZE_ALLOW_PRIVATE=true`, development only).
3. Select the assessment in the sidebar, open **Scanners → OWASP ZAP → Run scan**.
4. Pick an existing target (URL is prefilled) or enter a URL, choose **Baseline** (spider + passive; recommended) or **Full** (active scanning; only when `ZAP_ALLOW_ACTIVE=true`, and only with explicit authorization), confirm authorization, and run.
5. Progress, live ZAP logs, and alert/risk counts are shown. When ZAP returns its **traditional JSON** report, it is fed straight into the existing `importZap` workflow: findings are created as **Pending**, evidence/solution/reference are preserved, re-imports de-duplicate on `pluginid + endpoint`, and the raw report is kept. Human verification (Confirmed / Rejected, reject note, remediation notes) is unchanged. **AI remains advisory** and never changes status or score. A scan that completes with **no alerts** simply reports nothing to import.
6. **Nmap:** open **Scanners → Nmap → Run scan**, confirm authorization, and run against an in-scope host. The server derives one host from the authorized HTTP(S) URL and runs `nmap -oX report.xml -- <host>` as a single argv entry (no active/intrusive options, no scripts). Progress and logs are shown; a completed scan imports its raw XML through `previewNmap` / `importNmap`, creating recon plus optional **Informational Pending** findings from open ports. An empty completed scan reports no results. Cancelling the dialog stops frontend polling only; it does not cancel the server-side scan.
7. **Nuclei:** open **Scanners → Nuclei → Run scan**, confirm authorization, and run against an authorized HTTP(S) URL. Nuclei sends real requests (it is not passive), so explicit human confirmation and server-side scope validation (`ScanScopeValidator`, using `NUCLEI_ALLOW_PRIVATE` separately from `ZAP_ALLOW_PRIVATE`) are enforced. Only the single validated URL is scanned using the fixed safe tags (`cve,exposure,misconfig,tech`), bounded timeout/retries/rate limit, `-no-interactsh`, `-disable-redirects`, and `-disable-update-check` (no DAST, fuzzing, headless, code, file, brute-force, custom headers, proxies, or credentials). Completed scans validate the JSONL before setting `report_available: true`, store `report.jsonl` and `nuclei.log`, and feed results into `previewNuclei` / `importNuclei` as **Pending** findings only (de-duplicated by `source + template-id + matched-at`; zero-result scans record an honest completed scan without fabricating findings).
8. **SSLyze:** open **Scanners → SSLyze → Run scan**, confirm authorization, and run against an authorized HTTP(S) URL. SSLyze scans TLS configuration and certificates only (fixed `tls` profile: certificate chain, protocol versions, cipher suites, and known TLS issues) — it does not replace ZAP or Nuclei. The server validates scope with `ScanScopeValidator` using `SSLYZE_ALLOW_PRIVATE`, reduces the URL to `host:port` (443/80 defaults; bracketed IPv6; paths, queries, fragments, and credentials are never sent), and runs the fixed argv `sslyze --json_out <temp report.json> --certinfo --sslv2 --sslv3 --tlsv1 --tlsv1_1 --tlsv1_2 --tlsv1_3 --compression --early_data --openssl_ccs --heartbleed --robot --reneg --resum --fallback --supported_groups <host:port>` with a bounded timeout and no arbitrary flags, proxies, or extra targets. One SSLyze scan runs at a time (`.sslyze.lock`); a second attempt fails with "Another SSLyze scan is already running." Completed scans validate the JSON report before setting `report_available: true`, preserve the bytes unchanged in `report.json` alongside `sslyze.log`, and feed `previewSslyze` / `importSslyze` as **Pending** findings only (de-duplicated by `source + rule ID + endpoint`; zero-finding scans record an honest completed scan without fabricating findings). Failures, timeouts, non-zero exits, malformed reports, missing executables, and failed connectivity leave a terminal failed status with `report_available: false`. The live dialog follows the **run-first availability rule**: it never calls the health endpoint to pre-warn or disable **Run scan**, and shows `SSLyze is not installed or cannot run. Manual SSLyze JSON import is still available.` only after an actual scan attempt fails. Manual **Import SSLyze JSON** is always available offline, and the dialog never auto-confirms findings.

### API

All `/api/v1` routes except the auth login/recovery/invitation endpoints require a Sanctum session (`auth:sanctum`) for an active account. The SPA authenticates with cookies: fetch `/sanctum/csrf-cookie`, then send the session cookie plus `X-XSRF-TOKEN` on mutations. No access tokens are stored in the browser.

Workspace routes also require an active membership in the resolved workspace. The server checks permission keys from the member's role; the UI only hides actions. Scan files are scoped to the workspace that created them, so a scan id from another workspace returns `404`.

```text
POST /api/v1/auth/login              { email, password, remember? }
POST /api/v1/auth/logout
GET  /api/v1/auth/me                 → user, memberships, active workspace role + permissions
PATCH /api/v1/auth/profile           { name }
PUT  /api/v1/auth/password           { current_password, password, password_confirmation }
PATCH /api/v1/auth/workspace         { workspace_id }
POST /api/v1/auth/forgot-password    { email }
POST /api/v1/auth/reset-password     { email, token, password, password_confirmation }
GET  /api/v1/auth/invitations/{token}
POST /api/v1/auth/invitations/{token}

GET    /api/v1/workspaces/{workspace}/members                  → members.view
PATCH  /api/v1/workspaces/{workspace}/members/{member}         → members.update_role  { role }
DELETE /api/v1/workspaces/{workspace}/members/{member}         → members.remove
POST   /api/v1/workspaces/{workspace}/invitations              → members.invite  { email, role }

GET  /api/v1/health                                            → scans.view
POST /api/v1/scans            { url, profile?, assessment_id?, target_id?, target?, confirm_authorized, confirm_active? } → scans.run
GET  /api/v1/scans/{id}                                        → scans.view
GET  /api/v1/scans/{id}/report   → ZAP traditional JSON        → reports.view

GET  /api/v1/nmap/health         → Nmap availability/version   → scans.view
POST /api/v1/nmap/scans          { url, assessment_id?, target_id?, target?, confirm_authorized } → scans.run
GET  /api/v1/nmap/scans/{id}                                   → scans.view
GET  /api/v1/nmap/scans/{id}/report   → raw Nmap XML            → reports.view

GET  /api/v1/nuclei/health       → Nuclei availability/version → scans.view
POST /api/v1/nuclei/scans        { url, profile?: "safe", assessment_id?, target_id?, target?, confirm_authorized } → scans.run
GET  /api/v1/nuclei/scans/{id}                                 → scans.view
GET  /api/v1/nuclei/scans/{id}/report → raw Nuclei JSONL       → reports.view

GET  /api/v1/sslyze/health       → SSLyze availability/version → scans.view
POST /api/v1/sslyze/scans        { url, profile?: "tls", assessment_id?, target_id?, target?, confirm_authorized } → scans.run
GET  /api/v1/sslyze/scans/{id}                                 → scans.view
GET  /api/v1/sslyze/scans/{id}/report → raw SSLyze JSON        → reports.view
```
`POST /api/v1/scans`, `POST /api/v1/nmap/scans`, `POST /api/v1/nuclei/scans`, and `POST /api/v1/sslyze/scans` return `202` immediately; poll the matching `GET /{id}` until `status` is `completed` or `failed`. ZAP `profile: "full"` requires `ZAP_ALLOW_ACTIVE=true`; Nmap has no active/intrusive profile; Nuclei accepts only `profile: "safe"`; SSLyze accepts only `profile: "tls"` (the default) and always requires `confirm_authorized`. A single ZAP scan, a single Nmap scan, a single Nuclei scan, and a single SSLyze scan can each run at a time per backend (guarded by `.zap.lock`, `.nmap.lock`, `.nuclei.lock`, and `.sslyze.lock`). Each ZAP scan uses its own ZAP home and port and leaves any ZAP instance you already had open untouched. Nmap XML, Nuclei JSONL, and SSLyze JSON are validated before `report_available` becomes true, so a timeout, non-zero exit, failed connectivity check, or partial/malformed file is never imported. SSLyze health is diagnostic only: the live dialog respects the run-first availability rule and does not pre-check it or disable scanning. All scan artifacts live under `backend/storage/app/scans/{id}`, with no database persistence; SSLyze stores `request.json`, `status.json`, `report.json`, and `sslyze.log`, and its temporary `backend/storage/app/sslyze-runs/{id}` directory is removed after every run. The seeded matrix lets Viewers read scans/reports, Assessors run scans and manage findings, and only Admins manage members, roles, invitations, settings, and integrations. A workspace must always keep at least one active Admin.

### Backend tests + style

```powershell
cd backend
php artisan test --compact
vendor/bin/pint --dirty --format agent
```

## Deploy with Docker

A production Docker Compose setup lives at the repository root (`docker-compose.yml`,
`backend/Dockerfile`, `frontend/Dockerfile`). It serves the built SPA with nginx and
runs Laravel (PHP-FPM) with Nmap + Java + OWASP ZAP on **SQLite** inside a persistent
volume. See [`DEPLOYMENT.md`](DEPLOYMENT.md) for the full guide.

```powershell
cp .env.example .env          # then set APP_KEY, APP_URL, SANCTUM_STATEFUL_DOMAINS, admin password
docker compose up -d --build
```

---

## Notes

- Scanner design guides live at the repository root: `NMAP-DEV-SYSTEM-GUIDE.md`, `BURP-DEV-SYSTEM-GUIDE.md`, `NUCLEI-DEV-SYSTEM-GUIDE.md`, and `SSLYZE-DEV-SYSTEM-GUIDE.md`. OWASP ZAP, Nmap, Nuclei, and SSLyze are implemented; Burp Suite remains a documented plan.
- `docs/` currently matches a line in `.gitignore`, so it is not tracked. Remove that line if the proposal and project notes should be committed.
- Only scan the deployed RM Woodworks URL and assets explicitly authorized by the system owner. The GitHub repository URL is not an authorization to scan.
