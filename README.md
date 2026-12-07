# RM Woodworks: GAUGE

GAUGE is an AI-assisted security assessment platform for the RM Woodworks ERP inventory application.

The repository is a monorepo with two applications:

- `backend/` — Laravel REST API (PHP) — still a folder skeleton (no code yet).
- `frontend/` — React single-page application (Vite + TypeScript).

> **Status:** the frontend ships a complete in-app prototype under `/app/*` that starts empty and holds **real data** once you import scanner output or record findings manually. There is no simulated scanning and no demo findings. The AI assessor is an **optional, configurable integration** (disabled until you set the env vars in `frontend/.env`); when unconfigured the UI says so and never fakes a response. The landing page (`/`) and sign-in (`/login`) are static previews. The Laravel backend is still a skeleton.

---

## Tech stack

| Layer | Technology | Purpose |
|---|---|---|
| Frontend | React 19 + Vite + TypeScript | Assessments, scanners, findings, verification, reports |
| Backend | Laravel (PHP 8.4) | REST API, validation, tool/AI orchestration |
| Database | MySQL | Targets, scans, findings, AI analysis, verifications, reports |
| Tool 1 | Nmap | Host, port, and service discovery |
| Tool 2 | OWASP ZAP | Web application scanning / ZAP JSON import |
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
│   └── parsers.ts             # ZAP JSON + Nmap XML parsers (native JSON.parse/DOMParser)
├── lib/
│   ├── ai.ts                  # Optional AI assessor (interpretation + remediation)
│   ├── scoring.ts             # Score = 100 − weights of Confirmed (not Fixed) findings
│   └── time.ts                # Local date/time helpers
├── app/
│   ├── AppShell.tsx           # Sidebar + top bar + content shell
│   ├── Sidebar.tsx            # Flat nav + assessment selector
│   ├── TopBar.tsx             # Search, notifications, demo role switcher
│   ├── routeMeta.ts           # Route title/breadcrumb metadata
│   ├── components/            # PageHeader, DataTable, FilterBar, badges, dialogs, …
│   └── pages/                 # Overview, Assessments, Scanners, Findings, Verification, Reports, Settings
├── components/                # Logo, PostureGauge + landing-page components
├── pages/                     # Landing + Login (static previews)
└── styles/                    # tokens.css, global.css, app.css, landing/header/login/gauge css
```

### Navigation

The in-app menu is a single flat list: **Overview, Assessments, Scanners, Findings, Verification, Reports, Settings**.

- **Overview** — first-run checklist, posture gauge (the only dial), counters, severity/status/source breakdown, real score history (with table views), recent findings and activity.
- **Assessments** — create/edit/delete assessments; the detail page holds tabs for **Summary, Scope, Recon, Scans, Checklists, Findings, Reports**.
- **Scanners** — the home for **OWASP ZAP** and **Nmap**: import (drag-and-drop or file picker, with a preview + confirm step), scan history, preserved raw output.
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
- **No real keys, no password storage, no tool credentials** in the frontend. The AI key is optional and local-demo only; use the backend proxy mode for anything real.

---

## Repository layer

Because there is no backend yet, the frontend talks to a small repository (`src/data/repository.ts`) behind a clean async interface shaped to match the planned `/api/v1/*` endpoints:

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

### AI assessor (optional)

`src/lib/ai.ts` is the single AI integration point. It supports two modes:

| Mode | Env vars | Use |
|---|---|---|
| Backend proxy (recommended) | `VITE_AI_ENDPOINT` (+ optional `VITE_AI_MODEL`) | A backend holds the key and returns structured JSON. No key in the browser. |
| Direct browser call | `VITE_AI_PROVIDER` + `VITE_AI_API_KEY` (+ optional `VITE_AI_MODEL`/`VITE_AI_BASE_URL`) | Local demo only — the key is visible to the browser. |

Supported providers: `gemini`, `openai`, `deepseek` (OpenAI-compatible). Copy `frontend/.env.example` to `frontend/.env` to configure. When neither mode is set, the AI buttons are disabled and the UI states that AI is not configured.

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

## Next step: scaffold the Laravel backend

The backend is still a folder skeleton. Framework installers expect an empty target, so scaffold into a temporary folder and merge it in:

```powershell
composer create-project laravel/laravel backend-tmp
Copy-Item backend-tmp\* backend -Recurse -Force
Remove-Item backend-tmp -Recurse -Force
```

After scaffolding:

1. Configure MySQL in `backend/.env` and run `php artisan migrate`.
2. Set `QUEUE_CONNECTION=database` and `CACHE_STORE=file` (or `database`) so no Redis service is needed.
3. Add the CORS / API base URL for the React app in `frontend/.env`.
4. Add the Gemini key to `backend/.env` only.
5. Implement the MVP vertical slice before adding live Nmap/ZAP execution.

---

## Notes

- `docs/` currently matches a line in `.gitignore`, so it is not tracked. Remove that line if the proposal and project notes should be committed.
- Only scan the deployed RM Woodworks URL and assets explicitly authorized by the system owner. The GitHub repository URL is not an authorization to scan.
