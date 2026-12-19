# Burp Suite live scanning: implementation guide for coding agents

## 1. Goal

Add **live, server-side Burp Suite scanning** and **Burp XML import** to GAUGE with the same user experience, safety checks, persistence, naming, API style, dispatch pattern, testing style, and documentation standards as the existing OWASP ZAP and Nmap scanners.

The new **Burp Suite** card must be added as the **next row below the existing OWASP ZAP and Nmap cards** on the Scanners page. Do not replace, reorder, or redesign the existing two cards.

### Required frontend result

`frontend/src/app/pages/Scanners.tsx` already contains this two-column grid:

```tsx
<div className="tool-grid">
  <section className="panel tool-card" aria-labelledby="zap-card">...</section>
  <section className="panel tool-card" aria-labelledby="nmap-card">...</section>
</div>
```

`.tool-grid` is `grid-template-columns: repeat(2, minmax(0, 1fr))` on desktop (`frontend/src/styles/app.css`), so OWASP ZAP and Nmap occupy row 1. Add the Burp card **immediately after the Nmap `</section>` and before the closing `</div>` of `.tool-grid`**:

```tsx
<section className="panel tool-card" aria-labelledby="burp-card">
  <div className="panel-head-row">
    <h2 id="burp-card" className="panel-title mono">
      Burp Suite
    </h2>
    <Badge className="status-confirmed">Import ready</Badge>
  </div>
  <p className="muted">Web application scanning with Burp Suite Professional.</p>
  <dl className="side-list">
    <div><dt>Imports</dt><dd className="mono">{burpScans.length}</dd></div>
    <div><dt>Last import</dt><dd className="mono">{lastImport(burpScans)}</dd></div>
    <div><dt>Issues</dt><dd className="mono">{burpScans.reduce((n, s) => n + (s.issueCount ?? 0), 0)}</dd></div>
  </dl>
  <p className="muted mono hint">Burp: select the target, then Dashboard - Export - XML.</p>
  <div className="verdict-actions">
    <button type="button" className="btn btn-primary" onClick={() => setImportTool('Burp')}>
      <FileText size={16} aria-hidden="true" /> Import Burp XML
    </button>
  </div>
  <p className="muted">
    Run a live scan through a configured Burp Suite Professional REST API.
  </p>
  <button
    type="button"
    className="btn btn-outlined"
    disabled={!canMutate || !selectedAssessment}
    title={!selectedAssessment ? 'Select an assessment in the sidebar first.' : 'Run a live Burp Suite scan.'}
    onClick={() => setLiveBurpOpen(true)}
  >
    <ScanLine size={16} aria-hidden="true" /> Run scan
  </button>
</section>
```

This placement is required. With both new scanner guides implemented, the desktop order is:

1. OWASP ZAP
2. Nmap
3. Burp Suite
4. Nuclei

Burp Suite must come before Nuclei. If only Burp is implemented, it is the first card in row 2. At `max-width: 720px` the grid collapses to one column; the "next row" requirement applies to the desktop layout.

Add the state and dialog wiring:

```tsx
const [liveBurpOpen, setLiveBurpOpen] = useState(false);
const burpScans = scans.filter((s) => s.tool === 'Burp Suite');
```

```tsx
{liveBurpOpen && selectedAssessment ? (
  <LiveBurpDialog
    assessment={selectedAssessment}
    targets={targets}
    canMutate={canMutate}
    previewBurp={previewBurp}
    importBurp={importBurp}
    onClose={() => setLiveBurpOpen(false)}
  />
) : null}
```

Also update the page header, scan table counts, tool filter, empty state, scan-detail link, and import modal to understand Burp. Do **not** disable the Run scan button because `authorized` is false; the server rejects unauthorized or out-of-scope targets. Keep the existing OWASP ZAP and Nmap cards intact.

### Product truth: Burp Suite Professional is required for live scanning

Burp Suite Community Edition does not expose the REST API and cannot run automated scans. This feature must be honest about that:

- Do not bundle, redistribute, license, or silently launch Burp Suite.
- Live scanning requires an already-running **Burp Suite Professional** instance with its REST API enabled and an API key configured server-side.
- If Burp Professional is not configured, the health check reports unavailable, but the dialog must still let the user attempt the scan first (see the run-first availability rule below) and explain that manual Burp XML import still works if the scan fails.
- Tests must mock the Burp HTTP API. Tests must never require Burp, Java, a license, or network access.

Manual **Import Burp XML** always works without Burp installed.

### Run-first availability rule (do not preemptively throw "not installed or cannot run")

Live scanners must run the scan before reporting that Burp is not available. Advance detection/health checks can transiently fail or produce false negatives (Burp is still starting, the REST API or key is temporarily unreachable, a probe times out, or a prior request hits a server timeout). Showing an unavailable error before the user runs the scan can therefore falsely block or mislead the user even though an actual scan attempt succeeds.

- `GET /api/v1/burp/health` remains available for diagnostics/status, but the frontend must not use it to preemptively show the unavailable warning, disable the scan flow, or prevent the user from clicking **Run scan**.
- Let the user fill in the target, confirm authorization, and start the scan.
- Show `"Burp Suite Professional REST API is not configured. Manual Burp XML import is still available."` only after the scan actually fails because the Burp REST API is unconfigured, unreachable, rejects the key, or Burp cannot run the scan.
- If the scan succeeds, never show the unavailable message even if an earlier health probe said unavailable.
- Manual Burp XML import always remains available.

---

## 2. Repository facts: preserve these invariants

### Build on OWASP ZAP and Nmap, do not invent a new architecture

| Existing shared piece | Burp counterpart or reuse |
|---|---|
| `backend/routes/api.php` | Add a separate `/api/v1/burp/*` group. Do not change `/api/v1/scans` or `/api/v1/nmap/*`. |
| `ScanController` / `NmapScanController` | `BurpScanController`, cloned, returning `202`, `404`, `409`, `422`, and `500` consistently. |
| `StartZapScanRequest` / `StartNmapScanRequest` | `StartBurpScanRequest`, same Laravel validation conventions. |
| `ZapScanner` / `NmapScanner` | `BurpScanner` for the REST workflow. |
| `ScanStore` / `NmapScanStore` | `BurpScanStore` with Burp-specific filenames; do not reuse ZAP or Nmap filenames. |
| `ZapScanDispatcher` / `NmapScanDispatcher` | `BurpScanDispatcher`; do not dispatch a ZAP or Nmap command. |
| `RunZapScan` / `RunNmapScan` | `RunBurpScan`. |
| `ScanResource` / `NmapScanResource` | `BurpScanResource`. |
| `backend/config/scanner.php` | Add `scanner.burp`; reuse shared `dispatch` and `scans.disk` only. |
| `backend/.env.example` | Document only `BURP_*` variables that are actually implemented. |
| `ScanScopeValidator` | Reuse, with a separate policy key for `BURP_ALLOW_PRIVATE`. Never bypass it. |
| `LiveScanDialog` / `LiveNmapDialog` | `LiveBurpDialog`, cloning polling, accessibility, and authorization, but using the run-first availability pattern (do not warn from health before the scan runs). |
| `scannerApi.ts` | Add `startBurpScan`, `getBurpScan`, `fetchBurpReport`, `burpHealth`, and Burp types. |
| `parseZapReport` / `parseNmapReport` | Add `parseBurpReport`; leave existing parsers unchanged. |
| `previewZap` / `importZap` | Add `previewBurp` / `importBurp`, following ZAP's pending-finding behavior. |
| `types.ts` | Add `'Burp Suite'` to `ScanTool`, optional `issueCount` to `Scan`, and keep existing fields. |
| `repository.ts` | No new persistence. |

### Current persistence: no database

- Assessments, targets, scans, recon, findings, verification, remediation, checklists, activity, snapshots, and reports are stored in the browser `Workspace` under **`gauge.workspace.v1`**.
- There are no Laravel migrations, Eloquent models, or database tables for GAUGE assessments/findings. **Do not add a database for this task.**
- Backend scan artifacts are files under `backend/storage/app/scans/{id}`. Burp uses the shared scans disk with its own files.
- Burp artifacts are:

```text
backend/storage/app/scans/{id}/request.json
backend/storage/app/scans/{id}/status.json
backend/storage/app/scans/{id}/report.xml
backend/storage/app/scans/{id}/burp.log
```

`.gitignore` already ignores `/backend/storage/app/scans/*`; do not commit scan artifacts.

### Burp import model

`previewBurp(assessmentId, text)` returns:

```ts
{
  total: number;
  newCount: number;
  duplicateCount: number;
  issues: { type: string; title: string; severity: Severity }[];
}
```

`importBurp(assessmentId, fileName, text)` returns the existing `ImportResult`:

```ts
{
  findingsCreated: number;
  skipped: number; // duplicates already present in this assessment
  scanId: string;
}
```

`importBurp` must:

- call `parseBurpReport(text)`;
- create a `Scan` with `tool: 'Burp Suite'`, `status: 'completed'`, `sourceFile`, `rawOutput: text`, `alertCount: 0`, `findingCount`, `hostCount: 0`, `openPortCount: 0`, and `issueCount`;
- preserve the original XML byte-for-byte in `Scan.rawOutput`;
- create **Pending** findings only, never `Confirmed`, `Rejected`, or `Fixed`;
- map Burp severities (`High`, `Medium`, `Low`, `Information`) to GAUGE severities (`High`, `Medium`, `Low`, `Informational`);
- de-duplicate by `source + type + host + path`, matching the existing assessment's Burp findings;
- add activity and a score snapshot when findings were created;
- save through `repository.saveWorkspace`.

---

## 3. Safety requirements: match or strengthen ZAP and Nmap

1. **Explicit human authorization.** Require `confirm_authorized` on every scan. The UI must require the checkbox "I am authorized to test this target...". A boolean in a JSON body is not proof of authorization; it must come from a real user action.
2. **Server-side scope enforcement.** Re-run `ScanScopeValidator` in Laravel. Never trust frontend checks, `assessment_id`, `target_id`, or client-provided target scope. The authoritative scope still lives in the frontend today; be honest about that limitation.
3. **One authorized URL only.** Scan only the single validated HTTP(S) URL. Never scan discovered hosts, redirects, subdomains, IP ranges, or additional URLs. Do not accept target lists. Do not send the target to Burp as a scope pattern.
4. **Profile allow-list.** Only two profiles are valid:
   - `crawl` (default): Burp named configuration **Crawl only**. This is the safe default.
   - `audit`: Burp named configuration **Audit checks - light active**. Audit sends active attack traffic, so it requires both `BURP_ALLOW_ACTIVE=true` and `confirm_active: true`.
   Never accept arbitrary Burp scan configuration names, JSON configuration blobs, crawl/audit settings, or extra arguments from the request. If the configured named profile is unavailable, **fail closed**; never fall back to Burp's default scan configuration, which may include active auditing.
5. **Private target policy.** Add a separate `BURP_ALLOW_PRIVATE` setting and pass its policy key to `ScanScopeValidator`. Do not silently reuse `ZAP_ALLOW_PRIVATE` for Burp. Private, loopback, link-local, and reserved targets are blocked unless explicitly enabled for development.
6. **No out-of-band callbacks.** Do not configure Burp Collaborator, an external callback server, or any collaborator address from the request. Do not accept proxy, upstream, or credential settings. Document that leaving Collaborator unconfigured may reduce coverage for out-of-band vulnerability classes.
7. **No secrets.** `BURP_API_KEY` is server-only. Never return it in health, status, logs, errors, reports, tests, or frontend bundles. Never store the Authorization header. Do not put credentials in `BURP_API_URL`.
8. **No SSRF from user input.** `BURP_API_URL` is a server-side configuration value, never accepted in a scan payload. Validate it is HTTP(S). Do not allow a requester to point the backend at an arbitrary host. Keep it out of status responses except as a display-only configured value.
9. **No injection.** The target URL is passed to the Burp REST API as a JSON string. Validate the URL and scope before use. Use Laravel's HTTP client; never build a shell command for Burp.
10. **Bounded API access.** Use short connect/read timeouts, a fixed poll interval, a hard total scan deadline, and a bounded report size. Never poll forever. If the API supports cancellation, call it best-effort; a failed cancellation must not block terminal status.
11. **Report integrity.** Only set `report_available: true` after the report has been fetched, validated, and written atomically. A timeout, non-2xx response, malformed XML, missing `<issues>` root, oversized report, or partial fetch must leave the scan `failed` with no report.
12. **Concurrency.** Use a non-blocking `.burp.lock` under the scans disk. One Burp scan at a time. Do not interfere with `.zap.lock` or `.nmap.lock`. Return a terminal `failed` status with "Another Burp scan is already running." Release the lock in `finally`.
13. **Human verification remains unchanged.** Burp may create Pending findings only. It cannot set Confirmed, Rejected, Fixed, verdict notes, remediation status, or scores. AI remains advisory. Score remains `100 - weights of Confirmed findings that are not Fixed`.
14. **No hidden widening.** Do not change `SCAN_DISPATCH`, `SCAN_DISK`, `ZAP_*`, or `NMAP_*` settings. Every new `BURP_*` setting needs code, `.env.example`, tests, and README documentation.

---

## 4. Recommended backend contract

### Routes

Keep existing routes untouched:

```php
Route::prefix('v1/burp')->group(function (): void {
    Route::get('/health', [BurpScanController::class, 'health']);

    Route::post('/scans', [BurpScanController::class, 'store'])
        ->middleware('throttle:20,1');

    Route::get('/scans/{id}', [BurpScanController::class, 'show'])
        ->where('id', '[0-9A-HJKMNP-TV-Z]{26}')
        ->name('burp.scans.show');

    Route::get('/scans/{id}/report', [BurpScanController::class, 'report'])
        ->where('id', '[0-9A-HJKMNP-TV-Z]{26}')
        ->name('burp.scans.report');
});
```

### `POST /api/v1/burp/scans`

Request:

```json
{
  "url": "https://authorized.example",
  "profile": "crawl",
  "assessment_id": "A-1",
  "target_id": "T-1",
  "target": {
    "name": "Example",
    "domain": "example",
    "authorized_ips": ["93.184.216.34"],
    "exclusions": ["/logout"],
    "authorization_reference": "AUTH-2026-001",
    "valid_from": "2026-01-01",
    "valid_until": "2026-12-31"
  },
  "confirm_authorized": true
}
```

For an active audit, the request must also include:

```json
{
  "profile": "audit",
  "confirm_active": true
}
```

Validation and controller rules:

- `url`: required, HTTP(S), bounded length.
- `profile`: optional, only `crawl` or `audit`; default `crawl`.
- `confirm_authorized`: required and accepted.
- `confirm_active`: optional boolean; only meaningful for `audit`.
- `target`: optional array; pass to `ScanScopeValidator` unchanged.
- `profile === 'audit'` requires `scanner.burp.allow_active_scan === true` **and** `confirm_active === true`; otherwise return `422`.
- Call `ScanScopeValidator::validate($url, $target, 'scanner.burp.allow_private_targets')`.
- Create the job with `url`, `profile`, assessment/target identifiers, target name, target scope, and request time.
- Dispatch through `BurpScanDispatcher`.
- If dispatch fails, mark the job `failed` with a clear message and return `500`.
- Return `202` with `BurpScanResource`.

### Status

`GET /api/v1/burp/scans/{id}` returns `200` with `data`, or `404`:

```ts
export interface BurpScanStatus {
  id: string;
  status: 'pending' | 'running' | 'completed' | 'failed';
  progress: number;
  message: string;
  url: string;
  profile: 'crawl' | 'audit' | string;
  assessment_id?: string | null;
  target_id?: string | null;
  target_name?: string | null;
  report_available: boolean;
  issue_count?: number;
  high_count?: number;
  medium_count?: number;
  low_count?: number;
  info_count?: number;
  error?: string | null;
  log?: string[];
  created_at?: string;
  updated_at?: string;
  started_at?: string | null;
  finished_at?: string | null;
  report_url?: string | null;
}
```

Status progression must be deterministic:

```text
pending -> running -> completed
pending -> running -> failed
```

`report_available` is `false` until the report is validated and saved. `completed` with zero issues is valid.

### `GET /api/v1/burp/scans/{id}/report`

- `404` when the scan does not exist.
- `409` unless `status === 'completed'` and `report_available === true`.
- `200` with `Content-Type: application/xml` and `Content-Disposition: inline; filename="gauge-burp-{id}.xml"`.
- Return the preserved report bytes unchanged. Do not reserialize the XML.

### `GET /api/v1/burp/health`

```ts
export interface BurpScannerHealth {
  installed: boolean; // REST API reachable and API key accepted
  configured: boolean; // URL and API key are present
  api_url?: string | null;
  version?: string | null;
  dispatch?: string;
  timeout?: number;
  active_scan_enabled?: boolean;
  private_targets_allowed?: boolean;
}

export interface BurpHealthResponse {
  ok: boolean;
  burp?: BurpScannerHealth;
}
```

`installed` means "usable", not "Burp is installed on the server". Never return the API key. This endpoint is diagnostic only: a false/unavailable result must not cause the frontend to preemptively warn or block before the user attempts a scan (see run-first availability rule in section 1).

---

## 5. Backend file structure

```text
backend/app/Http/Controllers/Api/V1/BurpScanController.php
backend/app/Http/Requests/StartBurpScanRequest.php
backend/app/Http/Resources/BurpScanResource.php
backend/app/Services/Scanning/BurpScanner.php
backend/app/Services/Scanning/BurpScanStore.php
backend/app/Services/Scanning/BurpScanDispatcher.php
backend/app/Console/Commands/RunBurpScan.php
backend/tests/Feature/BurpScanTest.php
backend/tests/Feature/BurpScannerTest.php
backend/tests/Feature/BurpScanStoreTest.php
backend/tests/Feature/BurpScanDispatcherTest.php
backend/tests/Feature/RunBurpScanTest.php
backend/tests/Fixtures/burp-report.xml
```

### `BurpScanStore`

Clone `NmapScanStore`, replacing Nmap files and counts:

- `request.json`, `status.json`, `report.xml`, `burp.log`.
- Atomic JSON writes using a temporary file plus rename.
- `reportXml()` and `hasReport()` must only read `report.xml`.
- `limitLog()` uses `scanner.burp.max_log_lines`, not Nmap's or ZAP's value.
- Validate ULID IDs before building paths.
- Do not let any caller choose a filename or directory.

### `BurpScanDispatcher`

Clone the Nmap dispatcher:

- `background`: start `php artisan burp:scan {id}` detached.
- `sync`: run the scanner inline.
- Unknown dispatch mode: fail clearly.
- Never dispatch `zap:scan` or `nmap:scan`.

### `RunBurpScan`

```php
protected $signature = 'burp:scan {id}';
```

Resolve `BurpScanner`, run it, and return a non-zero exit code when the scanner fails. Laravel auto-discovers console commands.

### `BurpScanner`

`BurpScanner::run(string $id): bool`:

1. Read `request.json`; return `false` if missing.
2. Acquire `.burp.lock` non-blockingly; fail the status if another scan is running.
3. Update `status: running`, `progress: 5`, and a starting message.
4. Validate the server-side Burp configuration when the scan actually runs:
   - `scanner.burp.api_url` must be a valid HTTP(S) URL.
   - `scanner.burp.api_key` must be non-empty.
   - Do not reject the scan request or fail the dialog based solely on a prior health probe; health detection can produce false negatives. Only fail here, during the real scan, if the configuration or REST API is actually unusable.
   - If unavailable, fail with: "Burp Suite Professional REST API is not configured. Manual Burp XML import is still available."
5. Start the scan with the Burp REST API:

```http
POST {BURP_API_URL}/v0.1/scan
Authorization: Bearer {BURP_API_KEY}
Content-Type: application/json

{
  "urls": ["{validated URL}"],
  "scan_configurations": [
    { "type": "NamedConfiguration", "name": "Crawl only" }
  ]
}
```

For `audit`, use the configured allow-listed named configuration, default **Audit checks - light active**. Do not accept a configuration name from the request.

6. Extract `task_id` from the JSON body. If absent, inspect the `Location` header for the last path segment. Validate it with `[A-Za-z0-9_-]{1,128}` before inserting it into a URL. `rawurlencode()` it anyway.
7. Update status to `running`, `progress: 35`.
8. Poll:

```http
GET {BURP_API_URL}/v0.1/scan/{task_id}
Authorization: Bearer {BURP_API_KEY}
```

Every `scanner.burp.poll_interval` seconds until the hard deadline:

- `pending`, `running`, `paused` -> keep polling, update message.
- `succeeded` -> fetch report.
- `failed` or `cancelled` -> terminal failure with a sanitized message.
- Unknown status -> keep polling until the deadline, then fail. Do not assume success.
- Never log the API key or the Authorization header.

9. Fetch the report:

```http
GET {BURP_API_URL}/v0.1/scan/{task_id}/report
Authorization: Bearer {BURP_API_KEY}
Accept: application/xml
```

Version note: the exact report endpoint, `Accept` header behavior, and response encoding must be verified against the installed Burp Suite Professional version. Some versions return raw XML; some return JSON containing a base64-encoded `report`. Implement a small `BurpClient` or private method that handles both, and test both with `Http::fake()`. If the body is JSON with a `report` string, base64-decode it. If it is raw XML, use it directly. If neither yields XML, fail.

10. Validate the report before exposing it:
    - Size must not exceed `scanner.burp.max_report_bytes` (default 10 MiB).
    - Reject DOCTYPE/entity declarations, external entities, and network access. Parse with `LIBXML_NONET`; never resolve external entities.
    - Require a root `<issues>` element. An empty `<issues>` report is valid.
    - Parse counts without rewriting the report. Store the original bytes exactly.
11. Update `completed`, `progress: 100`, `report_available: true`, `message`, counts, `finished_at`.
12. On any exception: update `failed`, `progress: 100`, sanitized `error`, `finished_at`, and keep `report_available: false`; delete partial report files.
13. In `finally`, release the lock and clean any temporary files. Never leave a non-terminal status.

Use Laravel's HTTP client (`Http::withToken(...)->timeout(...)->connectTimeout(...)`), not shell commands and not raw cURL. Keep response bodies out of logs except short, sanitized error text.

### Report validation and counting

Use `DOMDocument` or `SimpleXMLElement` safely:

- Reject if loading fails.
- Require local root name `issues`.
- Iterate direct `<issue>` children.
- Count total issues.
- Count `High`, `Medium`, `Low`, and `Information` severities. Map unknown/missing severity to `info_count`.
- Optionally count unique `host + path` endpoints.
- Do not include request/response bodies in status or logs.

---

## 6. Scope validator changes

Extend `ScanScopeValidator::validate()` with an optional policy key, keeping existing callers source-compatible:

```php
public function validate(
    string $url,
    array $target = [],
    string $privatePolicyKey = 'scanner.zap.allow_private_targets',
): void
```

Use `$privatePolicyKey` inside `validateTargetIsPublic()` and include a scanner-appropriate hint in the error:

- ZAP callers: unchanged, `ZAP_ALLOW_PRIVATE`.
- Nmap callers: unchanged, existing shared policy.
- Burp caller: `scanner.burp.allow_private_targets`, hint `BURP_ALLOW_PRIVATE`.

Do not weaken domain, IP, exclusion, authorization-window, or private-address checks. Do not accept a URL from Burp's scan results as a new target.

---

## 7. Frontend `scannerApi` additions

Add types and functions to `frontend/src/lib/scannerApi.ts`:

```ts
export type BurpScanProfile = 'crawl' | 'audit';

export interface StartBurpScanPayload {
  url: string;
  profile?: BurpScanProfile;
  assessment_id?: string;
  target_id?: string;
  target?: LiveScanTarget;
  confirm_authorized: boolean;
  confirm_active?: boolean;
}

export async function startBurpScan(payload: StartBurpScanPayload): Promise<BurpScanStatus>
export async function getBurpScan(id: string): Promise<BurpScanStatus>
export async function fetchBurpReport(id: string): Promise<string>
export async function burpHealth(): Promise<BurpHealthResponse>
```

Requirements:

- Reuse `apiUrl`, `requestJson`, `unwrap`, `errorMessage`, and the existing polling conventions.
- `fetchBurpReport` sends `Accept: application/xml,text/xml` and returns `response.text()`.
- `burpHealth` calls `/api/v1/burp/health`.
- Do not send the API key from the browser. The browser only talks to GAUGE's backend.

---

## 8. `LiveBurpDialog`: clone ZAP/Nmap, replace output semantics

Create `frontend/src/app/components/LiveBurpDialog.tsx` by cloning `LiveNmapDialog`/`LiveScanDialog`. Match their focus handling, Escape behavior, status polling, and buttons, but use the run-first availability pattern: do not show the unavailable warning based on an advance health check; let the user attempt the scan first and show the unavailable guidance only if the scan attempt actually fails because Burp cannot run.

### Required fields

- Assessment target select.
- Target URL input.
- Profile select:
  - `Crawl only (safe)` — value `crawl`.
  - `Light audit (active, requires server opt-in)` — value `audit`.
- Authorization checkbox: "I am authorized to test this target and have permission to run this scan."
- If `audit`: an additional checkbox confirming active scanning.
- No pre-scan unavailable warning. Do not render "Burp Suite Professional REST API is not configured..." (or a "not installed/cannot run" message) from an advance health check or other pre-flight detection, because detection can fail transiently and cause a false error before the scan is attempted. Only when the scan response/status actually fails because Burp is unconfigured, unreachable, or cannot run, show: "Burp Suite Professional REST API is not configured. Manual Burp XML import is still available."
- Start scan button, disabled when running, unauthorized, or no URL.
- Status/progress/log area.
- On completion: issue counts, report availability, preview, and import button.

### `runScan`

```ts
const started = await startBurpScan({
  url: targetUrl.trim(),
  profile,
  assessment_id: assessment.id,
  target_id: selectedTarget?.id,
  target: selectedTarget
    ? {
        name: selectedTarget.name,
        domain: selectedTarget.domain,
        authorized_ips: selectedTarget.authorizedIps,
        exclusions: selectedTarget.exclusions,
        authorization_reference: selectedTarget.authorizationReference,
        valid_from: selectedTarget.validFrom,
        valid_until: selectedTarget.validUntil,
      }
    : undefined,
  confirm_authorized: authorizedChecked,
  ...(profile === 'audit' ? { confirm_active: activeConfirmed } : {}),
});
```

Poll `getBurpScan` every 1.5-2 seconds. Stop on `completed` or `failed`, on unmount, or after a bounded client-side deadline. Do not poll forever.

### `confirmImport`

1. Fetch the report with `fetchBurpReport(scanId)`.
2. Call `previewBurp(assessment.id, xml)`.
3. Call `importBurp(assessment.id, 'live-burp-{scanId}.xml', xml)`.
4. Close the dialog and let the existing toast/activity behavior report the result.
5. If the completed scan has zero issues, allow importing a `Scan` with `issueCount: 0`; do not parse an empty non-XML string. The backend must still provide a valid `<issues>` report.

Never auto-confirm findings.

### Scanner page rendering

Update `Scanners.tsx` so Burp scans are renderable:

```tsx
type Tool = 'ZAP' | 'Nmap' | 'Burp';
```

If the Nuclei guide is implemented at the same time, use `'ZAP' | 'Nmap' | 'Burp' | 'Nuclei'` instead.

```tsx
const burpScans = scans.filter((s) => s.tool === 'Burp Suite');
```

- Add `Burp Suite` to the tool filter.
- Update the counts cell:

```tsx
s.tool === 'OWASP ZAP'
  ? `${s.alertCount} alerts - ${s.findingCount} findings`
  : s.tool === 'Nmap'
    ? `${s.hostCount} hosts - ${s.openPortCount} open ports`
    : `${s.issueCount ?? 0} issues - ${s.findingCount} findings`
```

- For the scan detail action, Burp should link to findings (like ZAP), not recon.
- Update the page description and empty state to include Burp.
- Keep import modal branches explicit; do not let Burp fall through to Nmap parsing.

---

## 9. Burp XML parser and import

Add to `frontend/src/data/parsers.ts`:

```ts
export interface BurpIssue {
  type: string;
  name: string;
  severity: Severity;
  confidence?: string;
  host: string;
  path: string;
  location?: string;
  description?: string;
  remediation?: string;
  reference?: string;
  request?: string;
  response?: string;
}

export interface BurpReport {
  issues: BurpIssue[];
  duplicates: number;
}
```

### `parseBurpReport(text)`

- Reject empty text with a friendly error.
- Parse with `DOMParser` as `text/xml`.
- Reject parser errors with: "That file is not valid Burp XML."
- Require a root `<issues>` element. A valid empty `<issues>` report returns zero issues.
- For each direct `<issue>`:
  - `type` from `<type>`, fallback to name.
  - `name` from `<name>`.
  - `host` from `<host>`.
  - `path` from `<path>`.
  - `location` from `<location>`.
  - `severity`: `High` -> `High`, `Medium` -> `Medium`, `Low` -> `Low`, `Information` -> `Informational`, unknown -> `Informational`.
  - `confidence` from `<confidence>`.
  - Description: combine `<issueBackground>` and `<issueDetail>` after stripping HTML tags.
  - Remediation: combine `<remediationBackground>` and `<remediationDetail>` after stripping HTML tags.
  - Reference: read `<references>` if present.
  - Request/response: read `<requestresponse><request>` and `<response>`. Decode only when `base64="true"`; cap each field at 4 KiB. Never inject raw HTML into the DOM.
- De-duplicate within the report by `type + host + path`, counting duplicates.
- Do not throw merely because an optional field is missing. Do throw when the document/root is invalid.

### `previewBurp(assessmentId, text)`

- Parse the report.
- Build the existing dedupe key from current findings with `source === 'Burp Suite'`:
  `source|type|host|path`.
- Return `total`, `newCount`, `duplicateCount`, and a bounded list of issue summaries.

### `importBurp(assessmentId, fileName, text)`

- Parse and de-duplicate against existing Burp findings in the selected assessment.
- Create one `Finding` per new issue:

```ts
{
  id: nextId('F-', current.findings),
  assessmentId,
  severity,
  status: 'Pending',
  title: name || type,
  endpoint: `${host}${path}` or location,
  source: 'Burp Suite',
  date: todayISO(),
  evidence,
  description,
  confidence,
  reference,
  fix: remediation ?? 'Review the Burp issue and remediate the underlying weakness.',
  ai: '',
}
```

- `evidence` must include the Burp type, host/path, confidence, and truncated request/response if present. Preserve the full XML in `Scan.rawOutput`.
- Create the `Scan` described in section 2.
- Prepend the scan, append findings, add activity "Imported Burp report", and append a score snapshot only when findings were created.
- Toast a useful summary and return `ImportResult`.
- Never create Confirmed findings and never change existing findings.

### Manual import modal

Update `Scanners.tsx`:

- Extend `Tool` to include `'Burp'`.
- `accept` for Burp: `.xml,text/xml,application/xml`.
- On file load, call `previewBurp(selectedAssessment?.id ?? '', text)`.
- Render a Burp preview with total/new/duplicate counts and a short issue list.
- On import, call `importBurp(selectedAssessment.id, file.name, file.text)`.
- Title: "Import Burp XML".
- Add clear hint text that Burp exports XML from the Dashboard.
- Do not offer "create findings" for Burp; findings are the point of the import.

---

## 10. Configuration, environment, and documentation

### `backend/config/scanner.php`

Add a Burp block after Nmap:

```php
'burp' => [
    'api_url' => env('BURP_API_URL', 'http://127.0.0.1:1337'),

    'api_key' => env('BURP_API_KEY'),

    'crawl_configuration' => env('BURP_CRAWL_CONFIGURATION', 'Crawl only'),

    'audit_configuration' => env('BURP_AUDIT_CONFIGURATION', 'Audit checks - light active'),

    'timeout' => (int) env('BURP_SCAN_TIMEOUT', 900),

    'poll_interval' => (int) env('BURP_POLL_INTERVAL', 2),

    'max_log_lines' => (int) env('BURP_MAX_LOG_LINES', 300),

    'max_report_bytes' => 10 * 1024 * 1024,

    'allow_private_targets' => (bool) env('BURP_ALLOW_PRIVATE', false),

    'allow_active_scan' => (bool) env('BURP_ALLOW_ACTIVE', false),
],
```

### `backend/.env.example`

Add only implemented settings:

```ini
# --- GAUGE scanner (Burp Suite Professional) ---
# Burp Suite Community cannot run automated REST scans. Manual XML import works.
# Start Burp Professional, enable Settings - Suite - REST API, and copy the API key.
BURP_API_URL=http://127.0.0.1:1337
BURP_API_KEY=
BURP_CRAWL_CONFIGURATION=Crawl only
BURP_AUDIT_CONFIGURATION=Audit checks - light active
BURP_SCAN_TIMEOUT=900
BURP_POLL_INTERVAL=2
BURP_MAX_LOG_LINES=300
# Allow scans of localhost / private ranges (development only).
BURP_ALLOW_PRIVATE=false
# Active audit is intrusive; leave disabled unless you have explicit authorization.
BURP_ALLOW_ACTIVE=false
```

Do not put a real API key in `.env.example`, README, tests, logs, or commits.

### README updates

Update the README's scanner, API, environment, and live-scan sections:

- Burp Suite Professional REST API requirement.
- How to enable the REST API and set `BURP_API_KEY` server-side.
- `crawl` is safe/default; `audit` requires `BURP_ALLOW_ACTIVE=true` plus explicit UI confirmation.
- Manual Burp XML import works without Burp installed.
- Burp Community cannot run automated scans.
- New routes and example payloads.
- New env vars.
- Artifact layout and no-database persistence.
- Safety: authorized targets only, scope validation, no arbitrary configurations, no Collaborator configuration.
- This guide file itself must be committed at the repo root, not under ignored `docs/`.

Do not add a database, migrations, or new dependencies for this task.

---

## 11. Tests: implement with features, not a separate verification script

### Backend tests

Add feature tests mirroring the Nmap tests.

`BurpScanTest.php`:

- health returns `ok: false` when unconfigured, without the API key;
- health returns configured shape when the mocked API is reachable;
- valid `crawl` request returns `202`;
- invalid/missing `confirm_authorized` returns `422`;
- `audit` without `BURP_ALLOW_ACTIVE` returns `422`;
- `audit` without `confirm_active` returns `422`;
- `audit` with both succeeds;
- out-of-scope/excluded/expired target returns `422`;
- private target is blocked unless `BURP_ALLOW_PRIVATE=true`;
- unknown profile or arbitrary configuration name is rejected;
- show returns `404` for unknown IDs;
- report returns `409` before completion;
- report returns `200` with XML after completion;
- dispatch failure marks failed and returns `500`.

`BurpScannerTest.php` using `Http::fake()`:

- starts with the exact allow-listed named configuration;
- sends `Authorization: Bearer ...` and never exposes the key in status/log/error;
- extracts `task_id` from JSON and from `Location`;
- polls `pending`/`running` then succeeds;
- fetches raw XML and stores it byte-for-byte;
- handles a JSON/base64 report response;
- fails on non-2xx, timeout, unknown terminal status, missing task ID, malformed XML, missing `<issues>`, oversized report, and missing report;
- fails when unconfigured or when the REST API is unreachable during the scan; a failed/negative health probe alone must not replace the actual scan attempt;
- releases the lock and cleans partial artifacts on failure;
- counts severities and allows an empty `<issues>` report;
- rejects DOCTYPE/external entities.

`BurpScanStoreTest.php`:

- ULID validation;
- atomic request/status writes;
- report write/read;
- log cap uses `scanner.burp.max_log_lines`;
- no ZAP/Nmap filenames are touched.

`BurpScanDispatcherTest.php` / `RunBurpScanTest.php`:

- background vs sync;
- unknown dispatch mode fails;
- command runs the scanner and returns the right exit code.

### Frontend tests

- Parser: valid Burp XML, empty `<issues>`, invalid XML, missing root, severity/`Information` mapping, dedupe, base64 request/response cap, HTML stripping.
- `previewBurp`: counts new vs duplicate.
- `importBurp`: Pending only, dedupe, raw XML preserved, activity/snapshot when findings are created, `issueCount` set.
- `scannerApi`: URL, method, headers, payload, unwrap, error messages; report fetch uses XML Accept.
- `LiveBurpDialog`: requires authorization, does not show an unavailable warning before a scan is attempted (even if health is false or fails), shows unavailable guidance only after an actual scan failure, sends `confirm_active` only for audit, polls to completion, imports the report, handles failure.
- `Scanners.tsx`: Burp card appears in the second row after OWASP/Nmap, Run scan opens the dialog, import opens the Burp modal, filter/counts render, and empty state mentions Burp.

Run:

```powershell
cd backend
php artisan test --compact

cd ..\frontend
npm test
npm run build
```

If any PHP files are changed as part of the eventual implementation, run:

```powershell
cd backend
vendor/bin/pint --dirty --format agent
```

---

## 12. End-to-end verification

Use only a target you are explicitly authorized to test.

1. Start the backend and frontend.
2. Confirm the Scanners page shows row 1: OWASP ZAP, Nmap; row 2: Burp Suite (and Nuclei if implemented).
3. Without Burp running/configured, open the Burp dialog and confirm it does not show the unavailable warning before a scan is attempted, still allows the user to click Run scan, and only after the scan actually fails shows the unavailable guidance; XML import still works.
4. Import a known-good Burp XML report:
   - preview counts are correct;
   - findings are Pending;
   - raw XML is preserved on the scan;
   - duplicate import is skipped;
   - activity and snapshot update correctly.
5. Configure Burp Suite Professional REST API and `BURP_API_KEY`.
6. Run a `crawl` scan against an authorized target.
7. Confirm status polling reaches `completed`, report download works, preview/import work, and counts match.
8. Confirm `audit` is rejected unless `BURP_ALLOW_ACTIVE=true` and the UI confirmation is checked.
9. Confirm a failed/timeout scan never exposes a partial report and leaves a terminal failed status.
10. Confirm the API key never appears in browser responses, logs, errors, or artifacts.
11. Confirm ZAP and Nmap scans/imports still work unchanged.

---

## 13. Agent execution checklist

- [ ] Read `NMAP-DEV-SYSTEM-GUIDE.md` and follow its architecture and test style.
- [ ] Add `Burp Suite` to `ScanTool`; add optional `Scan.issueCount`.
- [ ] Add backend request/controller/resource/store/dispatcher/command/scanner.
- [ ] Add `/api/v1/burp/*` routes without touching existing routes.
- [ ] Implement the diagnostic health endpoint, the run-first availability rule (never preemptively warn/block from health; throw unavailable only after the scan actually fails), allow-listed `crawl`/`audit`, and active gating.
- [ ] Extend `ScanScopeValidator` with a policy key; preserve ZAP/Nmap behavior.
- [ ] Add backend tests with mocked Burp HTTP; never require Burp.
- [ ] Add frontend API, dialog, parser, preview/import, and card.
- [ ] Insert the card **immediately after the Nmap section** inside `.tool-grid`, so it renders in the next row.
- [ ] Update filter, counts, page text, empty state, scan detail, and import modal.
- [ ] Update config, `.env.example`, README, and this guide.
- [ ] Run backend tests, frontend tests, and frontend build.
- [ ] Run Pint if PHP changed.
- [ ] Confirm the working tree contains no scan artifacts, API keys, or generated reports.

---

## 14. Definition of done

- The Scanners page shows OWASP ZAP and Nmap in row 1 and Burp Suite in row 2 (before Nuclei if both are present).
- Burp XML import works offline and creates Pending findings from real Burp XML.
- Live Burp scanning works when Burp Suite Professional REST API is configured; otherwise the scan attempt fails clearly and import remains available. The dialog never preemptively claims Burp is unavailable before a scan is attempted.
- Only the single authorized URL is scanned; arbitrary configurations, extra URLs, private targets, and active audits are blocked by default.
- Reports are preserved only when complete and valid; failures never expose partial reports.
- API keys and secrets never leave the server.
- No database, migrations, or new dependencies were added.
- Existing ZAP and Nmap behavior remains unchanged.
- Backend and frontend tests pass, and the frontend builds.
- README/config/env documentation is updated, and this guide is committed at the repository root.
