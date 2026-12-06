# RM Woodworks: GAUGE

GAUGE is an AI-assisted security assessment platform for the RM Woodworks ERP inventory application.

The repository is a monorepo with two applications:

- `backend/` — Laravel REST API (PHP)
- `frontend/` — React single-page application (Vite)

> **Status:** the React frontend is scaffolded (Vite + TypeScript) with the GAUGE sign-in screen as a non-functional UI preview. The Laravel backend is still a folder skeleton.

---

## Tech stack

| Layer | Technology | Purpose |
|---|---|---|
| Frontend | React + Vite | Dashboard, findings, verification, reports |
| Backend | Laravel (PHP 8.4) | REST API, validation, tool/AI orchestration |
| Database | MySQL | Targets, scans, findings, AI analysis, verifications, reports |
| Tool 1 | Nmap | Host, port, and service discovery |
| Tool 2 | OWASP ZAP | Web application scanning / ZAP JSON import |
| AI | Gemini API (server-side) | Interpretation, remediation, risk prioritization |
| Deployment | Docker / Render | Hosting and demo environment |

Plain CSS is the default styling approach. TypeScript is the recommended frontend language; the structure also works with plain JavaScript if the team prefers it.

## Design system

The GAUGE app uses one color theme: black + violet.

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
| Fraunces | Display headlines and brand wordmark |
| Inter | Interface copy, labels, and controls |
| JetBrains Mono | Technical labels, readouts, and metadata |

The visual language is a precision measuring instrument: gauge ticks, calibration marks, a near-black surface, and a violet accent. Keep future screens on the same black + violet theme.

---

## Repository layout

```text
.
├── backend/                      # Laravel API
│   ├── app/
│   │   ├── Console/Commands/     # Artisan commands (e.g. zap:import)
│   │   ├── Enums/                # Severity, status, tool, and role enums
│   │   ├── Http/
│   │   │   ├── Controllers/Api/V1/  # Versioned API controllers
│   │   │   ├── Middleware/       # Auth, role, and scope middleware
│   │   │   ├── Requests/         # Form request validation
│   │   │   └── Resources/        # API response transformers
│   │   ├── Jobs/                 # Queued scans, AI analysis, reports
│   │   ├── Models/               # Eloquent models
│   │   ├── Policies/             # Authorization rules
│   │   ├── Providers/            # Service providers
│   │   └── Services/
│   │       ├── Ai/               # Gemini client, prompts, sanitization
│   │       ├── Parsing/          # ZAP JSON and Nmap output parsers
│   │       ├── Reporting/        # Report builder and PDF export
│   │       ├── Risk/             # Severity classification / prioritization
│   │       └── Scanning/         # Nmap and ZAP runners
│   ├── bootstrap/                # Laravel bootstrap files
│   ├── config/                   # Application configuration
│   ├── database/
│   │   ├── factories/            # Test/dev model factories
│   │   ├── migrations/           # Schema migrations
│   │   └── seeders/              # Seed data
│   ├── public/                   # Web root
│   ├── resources/views/          # Blade views (if needed)
│   ├── routes/                   # api.php, web.php, console.php
│   ├── storage/
│   │   ├── app/
│   │   │   ├── evidence/         # Screenshots, curl output, manual evidence
│   │   │   ├── reports/          # Generated report files (PDF)
│   │   │   └── scans/            # Raw imported scanner reports
│   │   ├── framework/            # Cache, sessions, compiled views
│   │   └── logs/                 # Application logs
│   └── tests/
│       ├── Feature/              # API / workflow tests
│       └── Unit/                 # Parser, risk, AI service tests
│
├── frontend/                     # React SPA
│   ├── public/                   # Static files
│   └── src/
│       ├── api/                  # HTTP client + endpoint functions
│       ├── assets/               # Images, icons, fonts
│       ├── components/
│       │   ├── layout/           # App shell, sidebar, topbar
│       │   └── ui/               # Button, card, table, badge, modal
│       ├── features/
│       │   ├── auth/             # Login / session handling
│       │   ├── dashboard/        # Assessment overview
│       │   ├── targets/          # Target and scope management
│       │   ├── scans/            # Scan history and ZAP import
│       │   ├── findings/         # Findings list and details
│       │   ├── verification/     # Human verification workflow
│       │   ├── reports/          # Report view and export
│       │   └── settings/         # Users, roles, tool/AI config
│       ├── hooks/                # Reusable React hooks
│       ├── lib/                  # Utilities, formatters, constants
│       ├── routes/               # Router and route guards
│       ├── styles/               # Global styles / design tokens
│       └── types/                # Shared API and domain types
│
├── docker/
│   ├── mysql/                    # MySQL container config
│   ├── nginx/                    # Web server config
│   ├── php/                      # PHP-FPM config
│   └── zap/                      # OWASP ZAP sidecar config
│
├── scripts/                      # Development and deployment helpers
├── docs/                         # Proposal, project details, MVP notes
└── README.md
```

---

## Architectural conventions

- **API-first:** the React app talks to Laravel only through `/api/v1/*`. No AI or tool credentials in the frontend.
- **Versioned API:** controllers live in `app/Http/Controllers/Api/V1/`.
- **One controller per resource:** `AuthController`, `TargetController`, `ScanController`, `FindingController`, `VerificationController`, `ReportController`, `DashboardController`.
- **Services hold business logic:** controllers validate and delegate; parsers, scanners, AI, risk, and reporting live in `app/Services/`.
- **Evidence is preserved:** raw ZAP/Nmap output is stored before parsing so findings remain traceable.
- **AI output is separate:** AI explanations and recommendations are stored separately from scanner evidence and human verification.
- **Human decision is final:** AI can never set a finding to `confirmed`; only an assessor can.
- **Scope is enforced server-side:** a scan request is rejected unless the target and assets are inside the approved scope.

### Core status values

| Field | Values |
|---|---|
| Finding verification | `needs_review`, `confirmed`, `rejected` |
| Severity | `critical`, `high`, `medium`, `low`, `informational` |
| Scan status | `pending`, `running`, `completed`, `failed` |
| Tool | `nmap`, `zap`, `manual` |

---

## MVP API surface

These are the endpoints the first vertical slice is expected to need:

```text
POST   /api/v1/auth/login
POST   /api/v1/auth/logout
GET    /api/v1/auth/me

GET    /api/v1/dashboard

GET    /api/v1/targets
POST   /api/v1/targets
PUT    /api/v1/targets/{target}

POST   /api/v1/scans/import/zap
GET    /api/v1/scans
GET    /api/v1/scans/{scan}

GET    /api/v1/findings
GET    /api/v1/findings/{finding}
POST   /api/v1/findings/{finding}/analyze
POST   /api/v1/findings/{finding}/verify

GET    /api/v1/reports
POST   /api/v1/reports
GET    /api/v1/reports/{report}
```

The MVP workflow is:

```text
ZAP JSON import → findings dashboard → AI interpretation → AI remediation
→ human verification → updated dashboard → report
```

---

## Frontend quick start

The React app is already scaffolded. Install dependencies and start Vite:

```powershell
cd frontend
npm install
npm run dev
```

The current screen is the GAUGE sign-in UI preview. The form does not call an API yet; submitting it only displays a notice that authentication is not connected.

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
