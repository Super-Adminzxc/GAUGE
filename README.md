# RM Woodworks: AI-Integrated Security

AI-assisted security assessment platform for the RM Woodworks ERP inventory application.

The repository is a monorepo with two applications:

- `backend/` — Laravel REST API (PHP)
- `frontend/` — React single-page application (Vite)

> **Status:** repository skeleton. Framework files (`composer.json`, `package.json`, `vite.config.*`, etc.) are added when the applications are scaffolded. The folders below define the intended organization from the project proposal.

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

## Next step: scaffold the frameworks

The skeleton is committed first so the folder plan is visible. Framework installers expect an empty target, so scaffold into a temporary folder and merge it in (or delete the placeholder folders first and recreate them after scaffolding).

```powershell
# Backend
composer create-project laravel/laravel backend-tmp
Copy-Item backend-tmp\* backend -Recurse -Force
Remove-Item backend-tmp -Recurse -Force

# Frontend
npm create vite@latest frontend-tmp -- --template react-ts
Copy-Item frontend-tmp\* frontend -Recurse -Force
Remove-Item frontend-tmp -Recurse -Force
```

After scaffolding:

1. Configure MySQL in `backend/.env` and run `php artisan migrate`.
2. Add the CORS / API base URL for the React app in `frontend/.env`.
3. Add the Gemini key to `backend/.env` only.
4. Implement the MVP vertical slice before adding live Nmap/ZAP execution.

---

## Notes

- `docs/` currently matches a line in `.gitignore`, so it is not tracked. Remove that line if the proposal and project notes should be committed.
- Only scan the deployed RM Woodworks URL and assets explicitly authorized by the system owner. The GitHub repository URL is not an authorization to scan.
