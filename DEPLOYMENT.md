# GAUGE — Deployment Guide

This guide covers deploying the **GAUGE** platform (Laravel API + React SPA + the
server-side **OWASP ZAP** and **Nmap** scanners) as a Docker Compose stack on a
single host.

> The database is **SQLite** (not MySQL). See
> [Database & persistence](#database--persistence) for what that means.

---

## 1. What ships in this setup

| File | Purpose |
|---|---|
| `docker-compose.yml` | Two services: `app` (PHP-FPM + scanners) and `web` (nginx + SPA). |
| `backend/Dockerfile` | PHP 8.4-FPM + Nmap + Java 17 + OWASP ZAP 2.17.1. |
| `backend/docker-entrypoint.sh` | Creates the SQLite DB, runs migrations + seeders, then starts PHP-FPM. |
| `backend/php-fpm.d/zz-gauge.conf` | PHP-FPM overrides (listen on `0.0.0.0:9000`, keep container env). |
| `frontend/Dockerfile` | Node build of the React SPA, served by nginx. |
| `frontend/nginx.conf` | SPA fallback + reverse proxy for `/api`, `/sanctum`, `/up`. |
| `.env.example` | Compose environment template (copy to `.env`). |

### Architecture

```text
                    ┌─────────────────────────────────────────────┐
 Browser ──:80────▶ │  web (nginx)                                │
                    │   /            → static SPA (dist)          │
                    │   /api,        ──fastcgi──▶  app (php-fpm)  │
                    │   /sanctum,                  ├─ Laravel API │
                    │   /up                        ├─ Nmap        │
                    │                              ├─ Java + ZAP  │
                    │                              └─ SQLite      │
                    └─────────────────────────────────────────────┘
                    SQLite + scan files live on the `gauge-storage`
                    named volume (survives container rebuilds).
```

- **Same-origin auth**: the SPA and API are served from one origin, so Sanctum
  cookie/CSRF auth works with no CORS configuration.
- **Scanners run server-side** inside the `app` container (never in the browser).

---

## 2. Prerequisites

- Docker Engine **24+** with the Compose v2 plugin (`docker compose version`).
- A domain/hostname pointing at the server (for `APP_URL`).
- HTTPS termination in front (a reverse proxy such as Caddy, Traefik, Nginx, or a
  managed load balancer). The containers serve HTTP; TLS should be added at the
  edge. *(Optional for a quick local test — see the cookie note below.)*

---

## 3. Quick start

```bash
# 1. Create your environment file
cp .env.example .env

# 2. Generate an APP_KEY and paste it into .env
docker run --rm php:8.4-cli php -r 'echo "base64:".base64_encode(random_bytes(32)).PHP_EOL;'

# 3. Edit .env: set APP_URL, APP_KEY, SANCTUM_STATEFUL_DOMAINS, and a strong
#    GAUGE_ADMIN_PASSWORD.

# 4. Build + start (first build is large — it downloads Java, ZAP, and npm deps)
docker compose up -d --build

# 5. Check logs until the app is healthy
docker compose logs -f app

# 6. Open http://<host>:<APP_PORT> and sign in with GAUGE_ADMIN_EMAIL / GAUGE_ADMIN_PASSWORD
```

On the very first start the `app` container runs `php artisan migrate --force`
and `php artisan db:seed --force`, then starts PHP-FPM. The `web` container waits
for `app` to report healthy before starting.

---

## 4. Configuration (`.env`)

| Variable | Default | Notes |
|---|---|---|
| `APP_URL` | `http://localhost` | Public URL, **no trailing slash**. Used for cookies, CORS, and links. |
| `APP_KEY` | *(required)* | Laravel encryption key. Keep it stable — changing it invalidates sessions. |
| `APP_PORT` | `80` | Host port mapped to the nginx container. |
| `GAUGE_ADMIN_EMAIL` | `admin@gauge.com` | Seeded admin email. |
| `GAUGE_ADMIN_PASSWORD` | `change-me-now` | **Change this.** Seeded admin password. |
| `GAUGE_ADMIN_NAME` | `GAUGE Admin` | Seeded admin display name. |
| `SESSION_SECURE_COOKIE` | `true` | Keep `true` behind HTTPS. Set `false` only for plain-HTTP testing. |
| `SANCTUM_STATEFUL_DOMAINS` | *(empty)* | Comma-separated host(s) of the SPA. **Set this to your domain** (must match `APP_URL`'s host), e.g. `gauge.example.com`. |
| `ZAP_ALLOW_PRIVATE` | `false` | Allow scanning loopback/private/reserved targets (dev only). |
| `ZAP_ALLOW_ACTIVE` | `false` | Allow ZAP **Full** (active) scans. Keep off unless explicitly authorized. |
| `GEMINI_API_KEY` / `GROQ_API_KEY` / `OPENROUTER_API_KEY` / `OPENAI_API_KEY` / `DEEPSEEK_API_KEY` | *(empty)* | AI assessor provider keys (optional). Held server-side; never shipped to the browser. |
| `VITE_AI_ENDPOINT` | *(empty)* | Point the SPA at the backend proxy, e.g. `/api/v1/ai/analyze`. Requires an `web` image rebuild. |
| `VITE_AI_PROVIDER` | `gemini` | Which provider the proxy routes to (`gemini` / `groq` / `openrouter` / `openai` / `deepseek`). |

> `SESSION_SECURE_COOKIE` and `ZAP_ALLOW_*` accept `true`/`false` and are
> coerced correctly by Laravel's `env()` helper.

---

## 5. First-run behavior

- The entrypoint creates `storage/app/database.sqlite` (on the persistent volume)
  and runs every migration.
- `db:seed` is **idempotent**: it creates the RBAC roles/permissions and the
  first workspace + admin account. Re-running it on restart is safe.
- The admin account is created **only if it does not already exist** — changing
  `GAUGE_ADMIN_*` later will not reset an existing account.

---

## 6. Production hardening checklist

- [ ] Set a strong, unique `APP_KEY` and `GAUGE_ADMIN_PASSWORD`.
- [ ] Serve over HTTPS and keep `SESSION_SECURE_COOKIE=true`.
- [ ] Set `SANCTUM_STATEFUL_DOMAINS` to your real domain.
- [ ] Keep `ZAP_ALLOW_PRIVATE=false` and `ZAP_ALLOW_ACTIVE=false` unless you
      understand the risk. Scanning is only allowed for explicitly authorized
      targets.
- [ ] Configure a real mailer (`MAIL_MAILER=smtp`, …) if you need password-reset
      and invitation emails. By default mail is written to the log.
- [ ] Do not expose the `app` container's port 9000 to the host (it is not, by
      default). Only `web` (nginx) publishes a port.
- [ ] Back up the `gauge-storage` volume (see below).

---

## 7. Day-to-day operations

```bash
docker compose up -d            # start / restart (idempotent)
docker compose logs -f app      # Laravel + scanner logs
docker compose logs -f web      # nginx logs
docker compose down             # stop (keeps the data volume)
docker compose down -v          # stop AND delete the data volume (destructive)
docker compose build --no-cache # full rebuild
docker compose exec app php artisan migrate --force   # apply new migrations
```

**Rebuild after code changes:**

```bash
docker compose build && docker compose up -d
```

Migrations/seeders run automatically on every `app` container start, so rolling
out schema changes is just `migrate` (via the entrypoint) or a rebuild.

---

## 8. Database & persistence

- **Driver**: SQLite, file at `/var/www/html/storage/app/database.sqlite`.
- **Persistence**: the `gauge-storage` named volume is mounted at
  `/var/www/html/storage`, which holds the SQLite file, scan artifacts
  (`storage/app/scans`, `zap-runs`, `nmap-runs`), cache, and logs. Rebuilding or
  replacing containers does **not** lose data.
- **Backup** (run on the host):

  ```bash
  docker compose exec app sh -c 'sqlite3 /var/www/html/storage/app/database.sqlite ".backup /tmp/db.sqlite"'
  docker cp $(docker compose ps -q app):/tmp/db.sqlite ./backup-$(date +%F).sqlite
  ```

  Or simply back up the named volume:
  `docker run --rm -v gauge-storage:/data -v "$PWD":/backup alpine tar czf /backup/gauge-storage.tgz -C /data .`

- **SQLite caveats**: SQLite is ideal for a single-instance, low-to-moderate
  concurrency deployment. It supports one writer at a time (readers are
  concurrent). Do not run multiple `app` replicas sharing one SQLite file. For
  multi-instance or high-write scale, switch to MySQL/PostgreSQL (the app already
  ships a `mysql` connection in `config/database.php`).

---

## 9. Scanners (ZAP + Nmap) in production

- Nmap (`nmap`) and OWASP ZAP 2.17.1 + Java 17 are baked into the `app` image.
- ZAP runs as a **per-scan daemon** with its own home dir and port, leaving any
  other ZAP instance untouched.
- Both scanners enforce the server-side authorization/scope rules: targets must
  have an authorization reference inside a valid date window, and private/
  loopback/reserved addresses are blocked unless `ZAP_ALLOW_PRIVATE=true`.
- **Burp Suite** and **Nuclei** are **not implemented yet** (design only) — see
  `BURP-DEV-SYSTEM-GUIDE.md` and `NUCLEI-DEV-SYSTEM-GUIDE.md`.

---

## 10. Optional features

- **AI assessor** is off by default. The production-safe mode is the backend
  proxy (`POST /api/v1/ai/analyze`), which calls the provider server-side so no
  key reaches the browser. To enable it: set the provider key(s) in `.env`
  (`GEMINI_API_KEY`, `GROQ_API_KEY`, `OPENROUTER_API_KEY`, …), then set
  `VITE_AI_ENDPOINT=/api/v1/ai/analyze` and `VITE_AI_PROVIDER`, and rebuild the
  `web` image. The direct-browser mode (keys in `frontend/.env`) is local-demo
  only. The UI says "AI not configured" until either mode is enabled.

---

## 11. Troubleshooting

| Symptom | Fix |
|---|---|
| `502 Bad Gateway` right after `up` | Wait for `app` to become healthy (`docker compose ps`). The entrypoint runs migrations first. |
| Login fails / cookies not persisted | Set `SANCTUM_STATEFUL_DOMAINS` to your domain; ensure `APP_URL` matches; ensure `SESSION_SECURE_COOKIE` matches HTTP vs HTTPS. |
| ZAP scan errors "Java … required" | The image installs Java 17 at `/usr/bin/java`; confirm `JAVA_PATH=/usr/bin/java`. |
| ZAP "not installed" | Confirm the image built (ZAP at `/opt/zaproxy/ZAP_2.17.1`). Clear build cache if needed. |
| Nmap "not installed" | Confirm the image includes `nmap` (`docker compose exec app nmap --version`). |
| `migrate` fails on startup | Check `docker compose logs app`; the SQLite file lives on the volume — ensure it is writable by `www-data`. |
| App very slow / "database locked" | SQLite single-writer: reduce concurrent scan jobs, or move to MySQL/PostgreSQL. |

---

## 12. Notes

- The repository README's tech-stack table still lists MySQL; this deployment
  intentionally uses **SQLite** (matching the current `DB_CONNECTION=sqlite`
  config). Update the README table if that matters to you.
- The empty `docker/mysql`, `docker/nginx`, `docker/php`, `docker/zap` folders
  are placeholder scaffolding and are **not** used by this setup.
- Only scan the RM Woodworks deployment URL and assets explicitly authorized by
  the system owner. The GitHub repository URL is not authorization to scan.
