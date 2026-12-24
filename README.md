<p align="center">
  <img src="assets/readme/banner.svg" width="1200" alt="GAUGE — AI-assisted security assessment platform with a large violet posture gauge reading 99 out of 100">
</p>

<h1 align="center">GAUGE</h1>

<p align="center">AI-assisted security assessment for the RM Woodworks ERP inventory application: scan authorized targets, verify evidence, and report only what a human confirms.</p>

<p align="center"><code>Monorepo</code> &nbsp; <code>Laravel 13 + PHP 8.4</code> &nbsp; <code>React 19 + Vite + TypeScript</code> &nbsp; <code>SQLite</code> &nbsp; <code>ZAP · Nmap · Nuclei · SSLyze</code></p>

<p align="center">
  <a href="#run-locally"><strong>Run locally</strong></a> &nbsp;·&nbsp;
  <a href="#at-a-glance"><strong>At a glance</strong></a> &nbsp;·&nbsp;
  <a href="#app-tour"><strong>App tour</strong></a> &nbsp;·&nbsp;
  <a href="#roles"><strong>Roles</strong></a> &nbsp;·&nbsp;
  <a href="#how-it-works"><strong>How it works</strong></a> &nbsp;·&nbsp;
  <a href="#explore-the-repository"><strong>Explore the repository</strong></a>
</p>

<p align="center"><sub><code>MEASURE · ANALYZE · VERIFY</code> &nbsp;|&nbsp; Want to help build it? Read <a href="CONTRIBUTING.md"><strong>CONTRIBUTING.md</strong></a></sub></p>

GAUGE keeps every scanner signal, explains it with optional AI assistance, and moves the posture score only when a human assessor confirms the evidence. Raw scanner output is preserved untouched, imports are stored as **Pending** findings, and live scans are restricted to targets with a recorded authorization inside a valid date window.

## At a glance

<table>
  <tr>
    <td align="center" width="25%"><strong>01 · Scope</strong><br><sub>Assessments, authorized targets, exclusions</sub></td>
    <td align="center" width="25%"><strong>02 · Scan</strong><br><sub>Live ZAP, Nmap, Nuclei, SSLyze + imports</sub></td>
    <td align="center" width="25%"><strong>03 · Verify</strong><br><sub>Evidence, human verdict, AI advisory</sub></td>
    <td align="center" width="25%"><strong>04 · Resolve</strong><br><sub>Remediation, retests, reports</sub></td>
  </tr>
</table>

## App tour

These **10 screenshots** were captured on **December 24, 2026** from the running local app (Vite frontend + Laravel API, signed in against the local workspace `RM Woodwork Review`). Select an image to open it at full size. The landing and sign-in pages are static previews; the workspace starts empty and holds real data once you import scanner output or record findings manually. There is no simulated scanning and no demo findings.

### Public pages

Explore GAUGE and reach the sign-in page.

<table>
  <tr>
    <td align="center" width="50%"><a href="assets/readme/landing-desktop.png"><img src="assets/readme/landing-desktop.png" width="510" alt="GAUGE landing page with the posture gauge hero"></a><br><strong>1 · Landing page</strong><br><sub>Platform introduction and posture gauge</sub></td>
    <td align="center" width="50%"><a href="assets/readme/signin.png"><img src="assets/readme/signin.png" width="510" alt="GAUGE sign in page"></a><br><strong>2 · Sign in</strong><br><sub>Authorized assessors only</sub></td>
  </tr>
  <tr>
    <td align="center" width="50%"><a href="assets/readme/landing-mobile.png"><img src="assets/readme/landing-mobile.png" width="180" alt="GAUGE mobile landing page hero"></a><br><strong>3 · Mobile hero</strong><br><sub>Responsive landing view at 390px</sub></td>
  </tr>
</table>

### Workspace

Capture scanner output, verify findings, and draft reports across the flat navigation: **Overview, Assessments, Scanners, Findings, Verification, Reports, Settings**.

<table>
  <tr>
    <td align="center" width="50%"><a href="assets/readme/overview.png"><img src="assets/readme/overview.png" width="510" alt="GAUGE Overview page with posture gauge, counters, severity distribution, and score history"></a><br><strong>1 · Overview</strong><br><sub>Posture gauge, counters, severity distribution, score history</sub></td>
    <td align="center" width="50%"><a href="assets/readme/assessments.png"><img src="assets/readme/assessments.png" width="510" alt="GAUGE Assessments page"></a><br><strong>2 · Assessments</strong><br><sub>Create, edit, and delete assessments; scope lives inside each assessment</sub></td>
  </tr>
  <tr>
    <td align="center" width="50%"><a href="assets/readme/scanners.png"><img src="assets/readme/scanners.png" width="510" alt="GAUGE Scanners page with OWASP ZAP, Nmap, Nuclei, and SSLyze cards"></a><br><strong>3 · Scanners</strong><br><sub>OWASP ZAP, Nmap, Nuclei, and SSLyze import + live scan cards</sub></td>
    <td align="center" width="50%"><a href="assets/readme/findings.png"><img src="assets/readme/findings.png" width="510" alt="GAUGE Findings page with filters and findings table"></a><br><strong>4 · Findings</strong><br><sub>Filter, search, and sort findings; open a row for evidence and AI notes</sub></td>
  </tr>
  <tr>
    <td align="center" width="50%"><a href="assets/readme/verification.png"><img src="assets/readme/verification.png" width="510" alt="GAUGE Verification page"></a><br><strong>5 · Verification</strong><br><sub>One-at-a-time pending queue; only a human verdict changes status</sub></td>
    <td align="center" width="50%"><a href="assets/readme/reports.png"><img src="assets/readme/reports.png" width="510" alt="GAUGE Reports page with section picker and preview"></a><br><strong>6 · Reports</strong><br><sub>11-section report picker, preview, print to PDF, and JSON download</sub></td>
  </tr>
  <tr>
    <td align="center" width="50%"><a href="assets/readme/settings.png"><img src="assets/readme/settings.png" width="510" alt="GAUGE Settings page"></a><br><strong>7 · Settings</strong><br><sub>Profile, preferences, AI assessor, activity log, and data tools</sub></td>
  </tr>
</table>

## Roles

| Current role | Main work |
| --- | --- |
| **Admin** | Manages workspace members, roles, invitations, settings, and integrations; runs scans and reviews findings alongside assessors |
| **Assessor** | Runs authorized scans, imports scanner output, confirms or rejects findings, records remediation and retest notes |
| **Viewer** | Read-only access to scans and reports |

A workspace must always keep at least one active Admin. Permission checks happen server-side; the UI only hides actions.

## How it works

1. **Scope** — create an assessment and add authorized targets with an authorization reference and a valid date window. Out-of-scope, excluded, expired, or unauthorized targets are rejected server-side.
2. **Scan or import** — run live OWASP ZAP, Nmap, Nuclei, or SSLyze scans server-side, or import their output offline. Raw output is preserved byte-for-byte and parsed data is stored separately.
3. **Verify** — every import creates **Pending** findings only. A human assessor marks each finding **Confirmed** or **Rejected** (rejecting requires a note). AI interpretation and remediation are available when configured, always labeled *not verified*, and never change status or the score.
4. **Resolve** — confirmed findings get remediation notes; marking **Fixed** requires a retest note and an Assessor/Admin role. The score is `100 − weights of Confirmed findings that are not Fixed`.
5. **Report** — the Reports page builds an 11-section report separating confirmed, pending, and rejected findings, with print-to-PDF and JSON download.

A failed retest or remaining pending finding stays visible; nothing is silently closed or fabricated. A completed scan with zero findings is recorded honestly as a zero-result scan. Burp Suite Professional is documented as a planned scanner but is **not implemented in code yet** — see the [project reference](CONTRIBUTING.md#planned-scanners-burp-suite).

## AI assessor (optional)

AI is a single optional integration point (`frontend/src/lib/ai.ts`) supporting `gemini`, `groq`, `openrouter`, `openai`, and `deepseek`.

| Mode | Env vars | Use |
| --- | --- | --- |
| Backend proxy (recommended) | `VITE_AI_ENDPOINT` + `VITE_AI_PROVIDER` (+ optional `VITE_AI_MODEL`) | Laravel holds the provider key and calls the provider server-side |
| Direct browser call | `VITE_AI_PROVIDER` + per-provider `VITE_*_API_KEY` | Local demo only — the key is visible to the browser |

When neither mode is configured, AI buttons are disabled and the UI says so — it never fakes a response. Two advisory actions are available from a finding: **AI interpretation** and **AI remediation**. Both are always labeled *not verified*; neither changes a finding's status or posture score.

## Run locally

You need **Node.js** (for the frontend) and **PHP 8.4 + Composer** (for the backend). Manual scanner import works offline; live scanning additionally needs the relevant tool installed (OWASP ZAP 2.17.1 Core + Java 17+, Nmap, Nuclei, SSLyze).

```powershell
# Frontend — http://localhost:5173
cd frontend
npm install
npm run dev

# Backend — http://127.0.0.1:8000
cd backend
composer install
Copy-Item .env.example .env
php artisan key:generate
php artisan serve
```

The Vite dev server proxies `/api` and `/sanctum` to `http://127.0.0.1:8000`. Sign in with the seeded admin account (`GAUGE_ADMIN_EMAIL` / `GAUGE_ADMIN_PASSWORD`, default `admin@gauge.com` / `password` — change these outside local development).

To try the OWASP ZAP workflow: create an assessment, open **Scanners** → **Import ZAP report** → **Load sample ZAP report** (a clearly labeled synthetic fixture) or your own ZAP traditional JSON export, confirm the preview, then verify findings under **Verification** and watch **Overview** update.

### Docker

A production Docker Compose setup lives at the repository root (`docker-compose.yml`, `backend/Dockerfile`, `frontend/Dockerfile`). It serves the built SPA with nginx and runs Laravel (PHP-FPM) with Nmap + Java + OWASP ZAP on SQLite in a persistent volume. See [`DEPLOYMENT.md`](DEPLOYMENT.md) for the full guide.

```powershell
cp .env.example .env          # then set APP_KEY, APP_URL, SANCTUM_STATEFUL_DOMAINS, admin password
docker compose up -d --build
```

## Security and validation

Only scan the deployed RM Woodworks URL and assets explicitly authorized by the system owner. The GitHub repository URL is not an authorization to scan. Private, loopback, and reserved targets are blocked unless a scanner's explicit `*_ALLOW_PRIVATE=true` development opt-in is set. Live scanners pass fixed flags, bounded timeouts, and single-scan locks; the browser never runs scanners or stores provider keys in backend-proxy mode.

| Command | Purpose |
| --- | --- |
| `cd frontend && npm run build` | Type-check and build the frontend |
| `cd frontend && npm test` | Run Vitest unit/component tests |
| `cd backend && php artisan test --compact` | Run Laravel feature tests |
| `cd backend && vendor/bin/pint --dirty --format agent` | Format touched PHP files |

For the full env-var reference, API route list, scanner safety rules, import formats, and design system, see the [project reference in CONTRIBUTING.md](CONTRIBUTING.md#project-reference).

## Explore the repository

| Area | Start here | What you will find |
| --- | --- | --- |
| App routes & shell | [frontend/src/App.tsx](frontend/src/App.tsx) | Public and `/app/*` routes, providers |
| UI screens | [frontend/src/app/pages/](frontend/src/app/pages/) | Overview, Assessments, Scanners, Findings, Verification, Reports, Settings |
| Central state | [frontend/src/store/AppStore.tsx](frontend/src/store/AppStore.tsx) | Single app store |
| Parsers & persistence | [frontend/src/data/](frontend/src/data/) | ZAP/Nmap/Nuclei/SSLyze parsers, repository layer |
| Scoring & AI | [frontend/src/lib/](frontend/src/lib/) | Scoring config, optional AI assessor, scanner API client |
| Landing & auth pages | [frontend/src/pages/](frontend/src/pages/) | Static landing and sign-in previews |
| Design tokens | [frontend/src/styles/](frontend/src/styles/) | Black + violet theme, gauge styles |
| API routes | [backend/routes/api.php](backend/routes/api.php) | Auth, workspaces, and scanner endpoints |
| Scanner services | [backend/app/Services/Scanning/](backend/app/Services/Scanning/) | Dispatchers, scope validation, scanners |
| Console commands | [backend/app/Console/Commands/](backend/app/Console/Commands/) | `zap:scan`, `nmap:scan`, `nuclei:scan`, `sslyze:scan` |
| Database | [backend/database/migrations/](backend/database/migrations/) | Workspaces, RBAC, assessments, scans, findings, reporting |
| Tests | [backend/tests/Feature/](backend/tests/Feature/) · [frontend/src/](frontend/src/) `*.test.ts(x)` | Feature and unit coverage |
| README assets | [assets/readme/](assets/readme/) | SVG banner and app screenshots used above |
| Contributing | [CONTRIBUTING.md](CONTRIBUTING.md) | Setup, conventions, PR checklist, full project reference |
