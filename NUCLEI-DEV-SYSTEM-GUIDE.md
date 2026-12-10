# Nuclei live scanning: implementation guide for coding agents

## 1. Goal

Add **live, server-side Nuclei scanning** and **Nuclei JSONL/JSON import** to GAUGE with the same user experience, safety checks, persistence, naming, API style, dispatch pattern, testing style, and documentation standards as the existing OWASP ZAP and Nmap scanners.

The new **Nuclei** card must be added as the **next row below the existing OWASP ZAP and Nmap cards** on the Scanners page. Do not replace, reorder, or redesign the existing two cards.

### Required frontend result

`frontend/src/app/pages/Scanners.tsx` already contains this two-column grid:

```tsx
<div className="tool-grid">
  <section className="panel tool-card" aria-labelledby="zap-card">...</section>
  <section className="panel tool-card" aria-labelledby="nmap-card">...</section>
</div>
```

`.tool-grid` is `grid-template-columns: repeat(2, minmax(0, 1fr))` on desktop (`frontend/src/styles/app.css`), so OWASP ZAP and Nmap occupy row 1. Add the Nuclei card **inside the same `.tool-grid`, before its closing `</div>`**:

- If Burp Suite is not implemented yet, insert **immediately after the Nmap `</section>`**.
- If Burp Suite is already implemented, insert **immediately after the Burp Suite `</section>`**.

This keeps the required desktop order:

1. OWASP ZAP
2. Nmap
3. Burp Suite (when present)
4. Nuclei

Nuclei must be the last card in row 2. At `max-width: 720px` the grid collapses to one column; the "next row" requirement applies to the desktop layout.

```tsx
<section className="panel tool-card" aria-labelledby="nuclei-card">
  <div className="panel-head-row">
    <h2 id="nuclei-card" className="panel-title mono">
      Nuclei
    </h2>
    <Badge className="status-confirmed">Import ready</Badge>
  </div>
  <p className="muted">Template-based vulnerability checks using safe template tags.</p>
  <dl className="side-list">
    <div><dt>Imports</dt><dd className="mono">{nucleiScans.length}</dd></div>
    <div><dt>Last import</dt><dd className="mono">{lastImport(nucleiScans)}</dd></div>
    <div><dt>Results</dt><dd className="mono">{nucleiScans.reduce((n, s) => n + (s.issueCount ?? 0), 0)}</dd></div>
  </dl>
  <p className="muted mono hint">nuclei -u &lt;authorized URL&gt; -jsonl -o report.jsonl</p>
  <div className="verdict-actions">
    <button type="button" className="btn btn-primary" onClick={() => setImportTool('Nuclei')}>
      <FileText size={16} aria-hidden="true" /> Import Nuclei JSONL
    </button>
  </div>
  <p className="muted">
    Run a live, non-DAST Nuclei scan on an authorized target, then import results.
  </p>
  <button
    type="button"
    className="btn btn-outlined"
    disabled={!canMutate || !selectedAssessment}
    title={!selectedAssessment ? 'Select an assessment in the sidebar first.' : 'Run a live Nuclei scan.'}
    onClick={() => setLiveNucleiOpen(true)}
  >
    <ScanLine size={16} aria-hidden="true" /> Run scan
  </button>
</section>
```

Add the state and dialog wiring:

```tsx
const [liveNucleiOpen, setLiveNucleiOpen] = useState(false);
const nucleiScans = scans.filter((s) => s.tool === 'Nuclei');
```

```tsx
{liveNucleiOpen && selectedAssessment ? (
  <LiveNucleiDialog
    assessment={selectedAssessment}
    targets={targets}
    canMutate={canMutate}
    previewNuclei={previewNuclei}
    importNuclei={importNuclei}
    onClose={() => setLiveNucleiOpen(false)}
  />
) : null}
```

Also update the page header, scan table counts, tool filter, empty state, scan-detail link, and import modal to understand Nuclei. Do **not** disable the Run scan button because `authorized` is false; the server rejects unauthorized or out-of-scope targets. Keep the existing OWASP ZAP and Nmap cards intact.

### Scope of the first Nuclei implementation

This guide intentionally implements only a **safe, non-DAST profile**:

- Template tags: `cve,exposure,misconfig,tech`
- No `-dast`
- No `-fuzz`
- No `-headless`
- No `-code`
- No `-file`
- No brute-force or default-login templates
- No Interactsh/OAST callbacks
- No redirects
- No custom templates, headers, proxies, or request bodies from the request

Nuclei sends real requests. It is not a passive scanner. A "safe" profile means bounded, non-DAST template selection, not zero risk. The feature requires explicit authorization and server-side scope validation.

---

## 2. Repository facts: preserve these invariants

### Build on OWASP ZAP and Nmap, do not invent a new architecture

| Existing shared piece | Nuclei counterpart or reuse |
|---|---|
| `backend/routes/api.php` | Add a separate `/api/v1/nuclei/*` group. Do not change `/api/v1/scans`, `/api/v1/nmap/*`, or `/api/v1/burp/*`. |
| `ScanController` / `NmapScanController` | `NucleiScanController`, cloned, returning `202`, `404`, `409`, `422`, and `500` consistently. |
| `StartZapScanRequest` / `StartNmapScanRequest` | `StartNucleiScanRequest`, same Laravel validation conventions. |
| `ZapScanner` / `NmapScanner` | `NucleiScanner` for the CLI workflow. |
| `ScanStore` / `NmapScanStore` | `NucleiScanStore` with Nuclei-specific filenames; do not reuse ZAP or Nmap filenames. |
| `ZapScanDispatcher` / `NmapScanDispatcher` | `NucleiScanDispatcher`; do not dispatch a ZAP or Nmap command. |
| `RunZapScan` / `RunNmapScan` | `RunNucleiScan`. |
| `ScanResource` / `NmapScanResource` | `NucleiScanResource`. |
| `backend/config/scanner.php` | Add `scanner.nuclei`; reuse shared `dispatch` and `scans.disk` only. |
| `backend/.env.example` | Document only `NUCLEI_*` variables that are actually implemented. |
| `ScanScopeValidator` | Reuse, with a separate policy key for `NUCLEI_ALLOW_PRIVATE`. Never bypass it. |
| `LiveScanDialog` / `LiveNmapDialog` | `LiveNucleiDialog`, cloning polling, accessibility, authorization, and health patterns. |
| `scannerApi.ts` | Add `startNucleiScan`, `getNucleiScan`, `fetchNucleiReport`, `nucleiHealth`, and Nuclei types. |
| `parseZapReport` / `parseNmapReport` | Add `parseNucleiReport`; leave existing parsers unchanged. |
| `previewZap` / `importZap` | Add `previewNuclei` / `importNuclei`, following ZAP's pending-finding behavior. |
| `types.ts` | Add `'Nuclei'` to `ScanTool`, optional `issueCount` to `Scan`, and keep existing fields. |
| `repository.ts` | No new persistence. |

### Current persistence: no database

- Assessments, targets, scans, recon, findings, verification, remediation, checklists, activity, snapshots, and reports are stored in the browser `Workspace` under **`gauge.workspace.v1`**.
- There are no Laravel migrations, Eloquent models, or database tables for GAUGE assessments/findings. **Do not add a database for this task.**
- Backend scan artifacts are files under `backend/storage/app/scans/{id}`. Nuclei uses the shared scans disk with its own files.
- Nuclei artifacts are:

```text
backend/storage/app/scans/{id}/request.json
backend/storage/app/scans/{id}/status.json
backend/storage/app/scans/{id}/report.jsonl
backend/storage/app/scans/{id}/nuclei.log
```

- Per-scan temporary execution files may live under `backend/storage/app/nuclei-runs/{id}` and must be deleted after the scan. Add `/backend/storage/app/nuclei-runs/` to `.gitignore` if that directory is used.
- `.gitignore` already ignores `/backend/storage/app/scans/*`; do not commit scan artifacts.

### Nuclei import model

`previewNuclei(assessmentId, text)` returns:

```ts
{
  total: number;
  newCount: number;
  duplicateCount: number;
  bySeverity: Record<Severity, number>;
}
```

`importNuclei(assessmentId, fileName, text)` returns the existing `ImportResult`:

```ts
{
  findingsCreated: number;
  skipped: number; // duplicates already present in this assessment
  scanId: string;
}
```

`importNuclei` must:

- call `parseNucleiReport(text)`;
- create a `Scan` with `tool: 'Nuclei'`, `status: 'completed'`, `sourceFile`, `rawOutput: text`, `alertCount: 0`, `findingCount`, `hostCount: 0`, `openPortCount: 0`, and `issueCount`;
- preserve the original JSONL byte-for-byte in `Scan.rawOutput`;
- create **Pending** findings only, never `Confirmed`, `Rejected`, or `Fixed`;
- map Nuclei severities (`critical`, `high`, `medium`, `low`, `info`, `unknown`) to GAUGE severities (`Critical`, `High`, `Medium`, `Low`, `Informational`);
- de-duplicate by `source + template-id + matched-at` against the assessment's existing Nuclei findings;
- add activity and a score snapshot when findings were created;
- save through `repository.saveWorkspace`.

Nuclei import does **not** modify recon in this task. Do not invent an `endpoint` recon kind or change the existing recon tables. If endpoint recon is desired later, implement it as a separate, tested feature.

---

## 3. Safety requirements: match or strengthen ZAP and Nmap

1. **Explicit human authorization.** Require `confirm_authorized` on every scan. The UI must require the checkbox "I am authorized to test this target...". A boolean in a JSON body is not proof of authorization; it must come from a real user action.
2. **Server-side scope enforcement.** Re-run `ScanScopeValidator` in Laravel. Never trust frontend checks, `assessment_id`, `target_id`, or client-provided target scope. The authoritative scope still lives in the frontend today; be honest about that limitation.
3. **One authorized URL only.** Scan only the single validated HTTP(S) URL. Never pass target lists, IP ranges, CIDRs, ASNs, OpenAPI specs, Burp files, or arbitrary input files to Nuclei. Do not scan discovered hosts or redirects.
4. **Fixed safe template profile.** Do not expose a profile selector that can widen template scope. Use the fixed allow-list `cve,exposure,misconfig,tech`. Never expose `-dast`, `-fuzz`, `-headless`, `-code`, `-file`, `-t`, `-w`, `-l`, `-im`, `-include-tags`, `-include-templates`, `-id`, `-author`, `-type`, `-payload`, or any arbitrary template selection to the request.
5. **No active/intrusive mode in this task.** Do not add `NUCLEI_ALLOW_ACTIVE`, a full profile, or a "run all templates" option. If product later requires one, it needs a separate design, explicit server opt-in, request confirmation, a bounded template allow-list, tests, and documentation.
6. **Private target policy.** Add a separate `NUCLEI_ALLOW_PRIVATE` setting and pass its policy key to `ScanScopeValidator`. Do not silently reuse `ZAP_ALLOW_PRIVATE` or `BURP_ALLOW_PRIVATE`. Private, loopback, link-local, and reserved targets are blocked unless explicitly enabled for development.
7. **No OAST/Interactsh.** Pass `-no-interactsh` to prevent external out-of-band callbacks. Do not accept an Interactsh server URL. Document that OAST-based templates are excluded.
8. **No redirects outside scope.** Pass `-disable-redirects` so requests stay on the validated URL. If a workflow genuinely needs redirects, re-scope the final URL and obtain authorization in a separate feature.
9. **No credentials, headers, or proxies.** Do not accept custom headers, cookies, basic-auth, client certificates, proxies, or `-H`, `-V`, `-proxy`, `-config`, `-resume`, or environment variables from the request. Nuclei runs unauthenticated. Do not log query strings or fragments.
10. **No injection.** Use Symfony `Process` with an **argv array**, not `Process::fromShellCommandline`, `exec`, `shell_exec`, `system`, `passthru`, or a concatenated shell command. Pass the target as the separate value of `-u`. Reject URLs with embedded credentials and invalid hosts before starting the process.
11. **Safe executable resolution.** Resolve `NUCLEI_PATH`, then `nuclei` / `nuclei.exe` on PATH. Never accept an arbitrary executable, template path, working directory, or environment from the scan request. Bound `nuclei -version`.
12. **Timeouts and cleanup.** Bound total process time (`scanner.nuclei.timeout`, env `NUCLEI_TIMEOUT`, conservative default), set an idle timeout, stop the process tree if supported, call `$process->stop(0)` in `finally`, close pipes, delete per-scan temp directories, release locks, and always write a terminal status. A timeout or partial JSONL file must **not** produce `report_available: true`.
13. **Concurrency.** Use a non-blocking `.nuclei.lock` under the scans disk. One Nuclei scan at a time. Do not interfere with `.zap.lock`, `.nmap.lock`, or `.burp.lock`. Return a terminal `failed` status with "Another Nuclei scan is already running." Release the lock in `finally`.
14. **Output validation.** Bound `nuclei.log`, process output, JSONL size, result count, and field lengths. Reject malformed JSONL, non-object records, missing required fields, and oversized reports. Preserve raw output exactly only after validation. Do not silently rewrite scanner output.
15. **No hidden widening.** Do not change `SCAN_DISPATCH`, `SCAN_DISK`, `ZAP_*`, `NMAP_*`, or `BURP_*` settings. Every new `NUCLEI_*` setting needs code, `.env.example`, tests, and README documentation.
16. **Human verification remains unchanged.** Nuclei may create Pending findings only. It cannot set Confirmed, Rejected, Fixed, verdict notes, remediation status, or scores. AI remains advisory. Score remains `100 - weights of Confirmed findings that are not Fixed`.

---

## 4. Recommended backend contract

### Routes

Keep existing routes untouched:

```php
Route::prefix('v1/nuclei')->group(function (): void {
    Route::get('/health', [NucleiScanController::class, 'health']);

    Route::post('/scans', [NucleiScanController::class, 'store'])
        ->middleware('throttle:20,1');

    Route::get('/scans/{id}', [NucleiScanController::class, 'show'])
        ->where('id', '[0-9A-HJKMNP-TV-Z]{26}')
        ->name('nuclei.scans.show');

    Route::get('/scans/{id}/report', [NucleiScanController::class, 'report'])
        ->where('id', '[0-9A-HJKMNP-TV-Z]{26}')
        ->name('nuclei.scans.report');
});
```

### `POST /api/v1/nuclei/scans`

Request:

```json
{
  "url": "https://authorized.example",
  "profile": "safe",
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

Validation and controller rules:

- `url`: required, HTTP(S), bounded length.
- `profile`: optional; only `safe` is valid. Default `safe`. Reject anything else with `422`.
- `confirm_authorized`: required and accepted.
- `target`: optional array; pass to `ScanScopeValidator` unchanged.
- Call `ScanScopeValidator::validate($url, $target, 'scanner.nuclei.allow_private_targets')`.
- Create the job with `url`, `profile: 'safe'`, assessment/target identifiers, target name, target scope, and request time.
- Dispatch through `NucleiScanDispatcher`.
- If dispatch fails, mark the job `failed` with a clear message and return `500`.
- Return `202` with `NucleiScanResource`.

### Status

`GET /api/v1/nuclei/scans/{id}` returns `200` with `data`, or `404`:

```ts
export interface NucleiScanStatus {
  id: string;
  status: 'pending' | 'running' | 'completed' | 'failed';
  progress: number;
  message: string;
  url: string;
  profile: 'safe' | string;
  assessment_id?: string | null;
  target_id?: string | null;
  target_name?: string | null;
  report_available: boolean;
  result_count?: number;
  critical_count?: number;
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

`report_available` is `false` until the output is validated and saved. `completed` with zero results is valid and must write an empty `report.jsonl`.

### `GET /api/v1/nuclei/scans/{id}/report`

- `404` when the scan does not exist.
- `409` unless `status === 'completed'` and `report_available === true`.
- `200` with `Content-Type: application/x-ndjson` and `Content-Disposition: inline; filename="gauge-nuclei-{id}.jsonl"`.
- Return the preserved JSONL unchanged. Empty report is a valid `200` with an empty body.
- The frontend may send `Accept: application/x-ndjson,application/json;q=0.8,text/plain;q=0.5`.

### `GET /api/v1/nuclei/health`

```ts
export interface NucleiScannerHealth {
  installed: boolean;
  path?: string | null;
  version?: string | null;
  dispatch?: string;
  timeout?: number;
  templates?: string | null;
  tags?: string;
  private_targets_allowed?: boolean;
}

export interface NucleiHealthResponse {
  ok: boolean;
  nuclei?: NucleiScannerHealth;
}
```

---

## 5. Backend file structure

```text
backend/app/Http/Controllers/Api/V1/NucleiScanController.php
backend/app/Http/Requests/StartNucleiScanRequest.php
backend/app/Http/Resources/NucleiScanResource.php
backend/app/Services/Scanning/NucleiScanner.php
backend/app/Services/Scanning/NucleiScanStore.php
backend/app/Services/Scanning/NucleiScanDispatcher.php
backend/app/Console/Commands/RunNucleiScan.php
backend/tests/Feature/NucleiScanTest.php
backend/tests/Feature/NucleiScannerTest.php
backend/tests/Feature/NucleiScanStoreTest.php
backend/tests/Feature/NucleiScanDispatcherTest.php
backend/tests/Feature/RunNucleiScanTest.php
backend/tests/Fixtures/nuclei-report.jsonl
```

### `NucleiScanStore`

Clone `NmapScanStore`, replacing Nmap files and counts:

- `request.json`, `status.json`, `report.jsonl`, `nuclei.log`.
- Atomic JSON writes using a temporary file plus rename.
- `reportJsonl()`, `writeReportJsonl()`, `hasReport()` only touch `report.jsonl`.
- `limitLog()` uses `scanner.nuclei.max_log_lines`.
- Validate ULID IDs before building paths.
- Do not let any caller choose a filename or directory.

### `NucleiScanDispatcher`

Clone the Nmap dispatcher:

- `background`: start `php artisan nuclei:scan {id}` detached.
- `sync`: run the scanner inline.
- Unknown dispatch mode: fail clearly.
- Never dispatch `zap:scan`, `nmap:scan`, or `burp:scan`.

### `RunNucleiScan`

```php
protected $signature = 'nuclei:scan {id}';
```

Resolve `NucleiScanner`, run it, and return a non-zero exit code when the scanner fails. Laravel auto-discovers console commands.

### `NucleiScanner`

`NucleiScanner::run(string $id): bool`:

1. Read `request.json`; return `false` if missing.
2. Acquire `.nuclei.lock` non-blockingly; fail the status if another scan is running.
3. Update `status: running`, `progress: 3`, and a starting message.
4. Resolve the executable. If missing, fail with: "Nuclei is not installed. Set NUCLEI_PATH or install Nuclei and make nuclei available on PATH."
5. Read the URL. Reject empty, invalid, or credential-bearing URLs. Log only scheme + host + path, never query strings, fragments, or credentials. Do not log `Process::getCommandLine()` verbatim; build a sanitized log line so query parameters and tokens cannot leak into `status.json` or `nuclei.log`.
6. Build the fixed safe argv array:

```php
$arguments = [
    $nucleiPath,
    '-u', $url,
    '-jsonl',
    '-o', $reportPath,
    '-silent',
    '-no-color',
    '-disable-update-check',
    '-no-interactsh',
    '-disable-redirects',
    '-tags', 'cve,exposure,misconfig,tech',
    '-severity', 'info,low,medium,high,critical',
    '-timeout', '10',
    '-retries', '1',
    '-rate-limit', '50',
];
```

If `scanner.nuclei.templates` is configured (an administrator-pinned template directory), append:

```php
$arguments[] = '-t';
$arguments[] = $configuredTemplatePath;
```

The configured template path is server-side only. Validate it exists and is readable. Never accept a template path, tag list, severity list, or Nuclei flag from the request.

7. Create `backend/storage/app/nuclei-runs/{id}` and set `$reportPath` to `report.jsonl` inside it. Ensure the directory is created safely and never derive it from user input.
8. Update `progress: 15`, message "Running safe Nuclei templates...", and log a sanitized command summary (fixed flags plus the redacted target host/path; never the full query string or raw `getCommandLine()` output).
9. Execute with Symfony `Process`:

```php
$process = new Process($arguments, base_path(), $this->environment());
$process->setTimeout($timeout);
$process->setIdleTimeout($timeout);
```

Capture output into the bounded log. In `finally`, stop the process if still running and release pipes.

10. If the process exits non-zero, fail even if a report file exists. Do not expose partial output.
11. If the process exits zero:
    - If the report file is missing, treat it as a valid zero-result scan and use an empty string. Nuclei may not create an output file when nothing matches.
    - Otherwise read it and enforce `scanner.nuclei.max_report_bytes`.
    - Validate the JSONL (see below).
    - Write the validated bytes to the store and set `report_available: true`.
12. Update `completed`, `progress: 100`, counts, `message`, `finished_at`. Log a summary.
13. On any exception: update `failed`, `progress: 100`, sanitized `error`, `finished_at`, keep `report_available: false`, and do not write a report.
14. In `finally`, delete the temp directory and release the lock. Never leave a non-terminal status.

Use `Process` with an argv array. Do not use a shell command, a batch file, or string concatenation.

### JSONL validation and counting

`analyzeReport(string $report): array`:

- Empty string is valid: zero results, all counts zero.
- Reject if `strlen($report) > scanner.nuclei.max_report_bytes` (default 10 MiB).
- Split on `\r\n`, `\n`, or `\r`; ignore blank lines.
- Reject if the number of non-blank lines exceeds `scanner.nuclei.max_results` (default 5,000).
- For each line:
  - `json_decode($line, true)`; reject on JSON error.
  - Require a JSON object/associative array.
  - Require a non-empty string `template-id`.
  - Require an `info` object with a non-empty string `name` and `severity`.
  - Require a non-empty `matched-at` or `host`.
- Count total valid records.
- Count `critical`, `high`, `medium`, `low`, and `info` severities case-insensitively. Map `unknown` and unrecognized values to `info_count`.
- Optionally count unique `template-id + matched-at` keys for diagnostics. Do not silently drop records; the frontend dedupes for findings, but the raw report stays intact.
- Do not log matched URLs or extracted values at info level.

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
- Nuclei caller: `scanner.nuclei.allow_private_targets`, hint `NUCLEI_ALLOW_PRIVATE`.

Do not weaken domain, IP, exclusion, authorization-window, or private-address checks. Do not accept a URL from Nuclei output as a new target.

---

## 7. Frontend `scannerApi` additions

Add types and functions to `frontend/src/lib/scannerApi.ts`:

```ts
export type NucleiScanProfile = 'safe';

export interface StartNucleiScanPayload {
  url: string;
  profile?: NucleiScanProfile;
  assessment_id?: string;
  target_id?: string;
  target?: LiveScanTarget;
  confirm_authorized: boolean;
}

export async function startNucleiScan(payload: StartNucleiScanPayload): Promise<NucleiScanStatus>
export async function getNucleiScan(id: string): Promise<NucleiScanStatus>
export async function fetchNucleiReport(id: string): Promise<string>
export async function nucleiHealth(): Promise<NucleiHealthResponse>
```

Requirements:

- Reuse `apiUrl`, `requestJson`, `unwrap`, `errorMessage`, and the existing polling conventions.
- `fetchNucleiReport` sends `Accept: application/x-ndjson,application/json;q=0.8,text/plain;q=0.5` and returns `response.text()`.
- `nucleiHealth` calls `/api/v1/nuclei/health`.
- Do not send template paths, flags, or extra arguments from the browser.

---

## 8. `LiveNucleiDialog`: clone ZAP/Nmap, replace output semantics

Create `frontend/src/app/components/LiveNucleiDialog.tsx` by cloning `LiveNmapDialog`/`LiveScanDialog`. Match their focus handling, Escape behavior, status polling, health messaging, and buttons.

### Required fields

- Assessment target select.
- Target URL input.
- Read-only profile line: "Safe templates: CVE, exposure, misconfig, tech. No DAST, fuzzing, headless, code, OAST, or redirects."
- Authorization checkbox: "I am authorized to test this target and have permission to run this scan."
- Health line. When unavailable, show: "Nuclei is not installed or cannot run. Manual Nuclei JSONL import is still available."
- Start scan button, disabled when running, unauthorized, or no URL.
- Status/progress/log area.
- On completion: result counts, report availability, preview, and import button.

There is no profile selector and no "active scan" checkbox in the first implementation.

### `runScan`

```ts
const started = await startNucleiScan({
  url: targetUrl.trim(),
  profile: 'safe',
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
});
```

Poll `getNucleiScan` every 1.5-2 seconds. Stop on `completed` or `failed`, on unmount, or after a bounded client-side deadline. Do not poll forever.

### `confirmImport`

1. Fetch the report with `fetchNucleiReport(scanId)`.
2. If the report is empty, call `importNuclei(assessment.id, 'live-nuclei-{scanId}.jsonl', '')` to record a completed zero-result scan.
3. Otherwise call `previewNuclei(assessment.id, text)` and `importNuclei(assessment.id, 'live-nuclei-{scanId}.jsonl', text)`.
4. Close the dialog and let the existing toast/activity behavior report the result.

Never auto-confirm findings. Never offer a "create findings" checkbox; Nuclei results are the findings.

### Scanner page rendering

Update `Scanners.tsx` so Nuclei scans are renderable:

```tsx
type Tool = 'ZAP' | 'Nmap' | 'Nuclei';
```

If Burp Suite is also implemented, use:

```tsx
type Tool = 'ZAP' | 'Nmap' | 'Burp' | 'Nuclei';
```

```tsx
const nucleiScans = scans.filter((s) => s.tool === 'Nuclei');
```

- Add `Nuclei` to the tool filter.
- Update the counts cell for three or four tools.
- For the scan detail action, Nuclei should link to findings (like ZAP), not recon.
- Update the page description and empty state to include Nuclei.
- Keep import modal branches explicit; do not let Nuclei fall through to Nmap parsing.

---

## 9. Nuclei JSONL parser and import

Add to `frontend/src/data/parsers.ts`:

```ts
export interface NucleiResult {
  templateId: string;
  name: string;
  severity: Severity;
  host: string;
  matchedAt: string;
  matcherName?: string;
  extractedResults: string[];
  description?: string;
  reference?: string;
  remediation?: string;
  curlCommand?: string;
  timestamp?: string;
}

export interface NucleiReport {
  results: NucleiResult[];
  duplicates: number;
}
```

### `parseNucleiReport(text)`

- Trim the text. Empty text returns `{ results: [], duplicates: 0 }`. The manual import modal must reject empty files before calling the parser.
- If the trimmed text starts with `[`, parse it as a JSON array.
- Otherwise split on CRLF/LF/CR and parse each non-blank line as JSON.
- Reject invalid JSON with a line-numbered, friendly error: "That file is not valid Nuclei JSONL (line N)."
- Reject non-object records.
- Require:
  - `template-id`: non-empty string.
  - `info.name`: non-empty string.
  - `info.severity`: string.
  - `matched-at` or `host`: non-empty string.
- Map fields:
  - `templateId`: `template-id`.
  - `name`: `info.name`.
  - `severity`: `critical` -> `Critical`, `high` -> `High`, `medium` -> `Medium`, `low` -> `Low`, `info`/`unknown`/anything else -> `Informational`.
  - `host`: `host`.
  - `matchedAt`: `matched-at`, fallback to `host`.
  - `matcherName`: `matcher-name`.
  - `extractedResults`: string array from `extracted-results`; ignore non-strings.
  - `description`: `info.description`.
  - `reference`: join `info.reference` if it is an array, or use a string.
  - `remediation`: `info.remediation`.
  - `curlCommand`: `curl-command`.
  - `timestamp`: `timestamp`.
- De-duplicate within the report by `templateId + matchedAt`, counting duplicates. Keep the first record.
- Do not render HTML from any field. Treat all fields as plain text.

### Evidence assembly

For each finding, build bounded evidence:

```text
Template: <template-id>
Matched at: <matched-at>
Matcher: <matcher-name>
Extracted: <extracted-results joined>
Curl: <curl-command>
```

Cap the evidence at 4 KiB. Preserve the full JSONL in `Scan.rawOutput`. Do not include raw request/response because the safe scan uses `-or` (omit raw) and no authentication is configured.

### `previewNuclei(assessmentId, text)`

- Parse the report.
- Build the existing dedupe key from current findings with `source === 'Nuclei'`:
  `source|templateId|matchedAt`.
- Return `total`, `newCount`, `duplicateCount`, and `bySeverity`.
- Bound any preview list so a huge report cannot freeze the dialog.

### `importNuclei(assessmentId, fileName, text)`

- Parse and de-duplicate against existing Nuclei findings in the selected assessment.
- Create one `Finding` per new result:

```ts
{
  id: nextId('F-', current.findings),
  assessmentId,
  severity,
  status: 'Pending',
  title: name,
  endpoint: matchedAt || host,
  source: 'Nuclei',
  date: todayISO(),
  evidence,
  description,
  reference,
  fix: remediation ?? 'Review the matched Nuclei template and remediate the underlying weakness.',
  ai: '',
}
```

- Create the `Scan` described in section 2.
- Prepend the scan, append findings, add activity "Imported Nuclei report", and append a score snapshot only when findings were created.
- Toast a useful summary and return `ImportResult`.
- If the text is empty, create a completed `Scan` with zero issues and no findings.
- Never create Confirmed findings and never change existing findings.
- Do not modify recon.

### Manual import modal

Update `Scanners.tsx`:

- Extend `Tool` to include `'Nuclei'`.
- `accept` for Nuclei: `.json,.jsonl,application/json,application/x-ndjson`.
- On file load:
  - reject empty files with "That file is empty.";
  - call `previewNuclei(selectedAssessment?.id ?? '', text)`.
- Render a Nuclei preview with total/new/duplicate counts and severity breakdown.
- On import, call `importNuclei(selectedAssessment.id, file.name, file.text)`.
- Title: "Import Nuclei JSONL".
- Add hint text: `nuclei -u <authorized URL> -jsonl -o report.jsonl`.
- Do not offer "create findings" for Nuclei; findings are the point of the import.

---

## 10. Configuration, environment, and documentation

### `backend/config/scanner.php`

Add a Nuclei block after Nmap (and after Burp if present):

```php
'nuclei' => [
    'path' => env('NUCLEI_PATH'),

    'timeout' => (int) env('NUCLEI_TIMEOUT', 600),

    'max_log_lines' => (int) env('NUCLEI_MAX_LOG_LINES', 300),

    'max_report_bytes' => 10 * 1024 * 1024,

    'max_results' => 5000,

    'templates' => env('NUCLEI_TEMPLATES'),

    'tags' => 'cve,exposure,misconfig,tech',

    'allow_private_targets' => (bool) env('NUCLEI_ALLOW_PRIVATE', false),
],
```

Do not add `NUCLEI_ALLOW_ACTIVE` in this task. Do not expose `tags` as an environment variable; the safe allow-list is fixed.

### `backend/.env.example`

Add only implemented settings:

```ini
# --- GAUGE scanner (Nuclei) ---
# Leave NUCLEI_PATH empty to use nuclei / nuclei.exe on PATH.
NUCLEI_PATH=
NUCLEI_TIMEOUT=600
NUCLEI_MAX_LOG_LINES=300
# Optional: an administrator-pinned template directory. Leave empty for the default installed templates.
NUCLEI_TEMPLATES=
# Allow scans of localhost / private ranges (development only).
NUCLEI_ALLOW_PRIVATE=false
```

Do not add arbitrary flags, DAST settings, proxy settings, or custom headers to `.env.example`.

### README updates

Update the README's scanner, API, environment, live-scan, and safety sections:

- Install Nuclei and make `nuclei` / `nuclei.exe` available on PATH, or set `NUCLEI_PATH`.
- Template installation/update is an administrator step (`nuclei -update-templates`), not something the scan does. Scans use `-disable-update-check`.
- The first implementation uses a fixed safe tag set: `cve,exposure,misconfig,tech`; no DAST, fuzzing, headless, code, file, brute-force, or OAST templates.
- `-no-interactsh` and `-disable-redirects` are fixed safety flags.
- Manual Nuclei JSONL/JSON import works without Nuclei installed.
- New routes and example payloads.
- New env vars.
- Artifact layout (`report.jsonl`, `nuclei.log`) and no-database persistence.
- Scope and authorization requirements.
- This guide file itself must be committed at the repo root, not under ignored `docs/`.

Add `/backend/storage/app/nuclei-runs/` to `.gitignore` if the scanner uses that temp directory.

Do not add a database, migrations, or new dependencies for this task.

---

## 11. Tests: implement with features, not a separate verification script

### Backend tests

Add feature tests mirroring the Nmap tests.

`NucleiScanTest.php`:

- health returns `ok: false` when Nuclei is missing, with a clear shape;
- health returns `ok: true` and version when the executable is available;
- valid safe request returns `202`;
- invalid/missing `confirm_authorized` returns `422`;
- unknown profile (`full`, `dast`, arbitrary string) returns `422`;
- out-of-scope/excluded/expired target returns `422`;
- private target is blocked unless `NUCLEI_ALLOW_PRIVATE=true`;
- show returns `404` for unknown IDs;
- report returns `409` before completion;
- report returns `200` with JSONL after completion;
- empty completed report returns `200` with an empty body;
- dispatch failure marks failed and returns `500`.

`NucleiScannerTest.php` using a fake executable, like `NmapScannerTest`:

- builds the exact safe argv: executable, `-u`, URL, `-jsonl`, `-o`, report path, `-silent`, `-no-color`, `-disable-update-check`, `-no-interactsh`, `-disable-redirects`, `-tags`, fixed tags, `-severity`, `-timeout`, `-retries`, `-rate-limit`;
- does not include `-dast`, `-fuzz`, `-headless`, `-code`, `-file`, `-t`, `-w`, `-l`, `-H`, `-proxy`, `-config`, or `-resume` unless `NUCLEI_TEMPLATES` is explicitly configured;
- rejects URLs with embedded credentials, invalid hosts, spaces, shell metacharacters, and leading `-`;
- counts results and severities;
- accepts an empty report as completed with zero results;
- fails on malformed JSONL, a JSON array instead of JSONL from the process, non-object records, missing required fields, oversized report, and too many results;
- fails on non-zero exit even with a valid report;
- fails on timeout and leaves `report_available: false`;
- releases the lock and cleans the temp directory on success and failure;
- fails when the executable is missing;
- never leaks the full URL query string or credentials into logs;
- respects `NUCLEI_TEMPLATES` when configured and rejects a missing/unreadable template path.

`NucleiScanStoreTest.php`:

- ULID validation;
- atomic request/status writes;
- JSONL write/read and empty report handling;
- log cap uses `scanner.nuclei.max_log_lines`;
- no ZAP/Nmap/Burp filenames are touched.

`NucleiScanDispatcherTest.php` / `RunNucleiScanTest.php`:

- background vs sync;
- unknown dispatch mode fails;
- command runs the scanner and returns the right exit code.

### Frontend tests

- Parser: JSONL, JSON array, single object if supported, empty text, blank lines, malformed line, non-object, missing fields, severity mapping, dedupe, evidence cap, plain-text handling.
- `previewNuclei`: counts new vs duplicate and severity breakdown.
- `importNuclei`: Pending only, dedupe, raw JSONL preserved, activity/snapshot when findings are created, `issueCount` set, empty report creates a zero-result scan.
- `scannerApi`: URL, method, headers, payload, unwrap, error messages; report fetch uses NDJSON Accept.
- `LiveNucleiDialog`: requires authorization, shows health failure, sends only safe profile fields, polls to completion, imports the report, handles empty and failed scans.
- `Scanners.tsx`: Nuclei card appears in the second row after OWASP/Nmap (and after Burp if present), Run scan opens the dialog, import opens the Nuclei modal, filter/counts render, and empty state mentions Nuclei.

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
2. Confirm the Scanners page shows row 1: OWASP ZAP, Nmap; row 2: Nuclei (after Burp Suite if implemented).
3. Without Nuclei installed, open the Nuclei dialog and confirm it reports unavailable and still allows JSONL import.
4. Import a known-good Nuclei JSONL report:
   - preview counts and severity breakdown are correct;
   - findings are Pending;
   - raw JSONL is preserved on the scan;
   - duplicate import is skipped;
   - activity and snapshot update correctly;
   - recon is unchanged.
5. Install Nuclei, update templates as an administrator, and confirm `GET /api/v1/nuclei/health` reports the version.
6. Run a safe scan against an authorized target.
7. Confirm status polling reaches `completed`, report download works, preview/import works, and counts match.
8. Confirm a zero-result scan completes with an empty report and creates a zero-result scan record.
9. Confirm a malformed report, non-zero exit, timeout, or missing executable leaves a terminal failed status with no report.
10. Confirm private targets are blocked unless `NUCLEI_ALLOW_PRIVATE=true`.
11. Confirm the command contains no `-dast`, `-fuzz`, `-headless`, `-code`, `-file`, `-H`, `-proxy`, `-config`, `-resume`, `-interactsh-server`, or user-supplied template/args.
12. Confirm ZAP, Nmap, and Burp scans/imports still work unchanged.

---

## 13. Agent execution checklist

- [ ] Read `NMAP-DEV-SYSTEM-GUIDE.md` and follow its architecture and test style.
- [ ] Add `Nuclei` to `ScanTool`; add optional `Scan.issueCount`.
- [ ] Add backend request/controller/resource/store/dispatcher/command/scanner.
- [ ] Add `/api/v1/nuclei/*` routes without touching existing routes.
- [ ] Implement only the fixed safe profile and exact argv allow-list.
- [ ] Extend `ScanScopeValidator` with a policy key; preserve ZAP/Nmap/Burp behavior.
- [ ] Add backend tests with a fake executable; never require Nuclei.
- [ ] Add frontend API, dialog, parser, preview/import, and card.
- [ ] Insert the card **immediately after the Nmap section** inside `.tool-grid`; if Burp is present, insert **immediately after the Burp section**. It must render in the next row.
- [ ] Update filter, counts, page text, empty state, scan detail, and import modal.
- [ ] Update config, `.env.example`, README, `.gitignore`, and this guide.
- [ ] Run backend tests, frontend tests, and frontend build.
- [ ] Run Pint if PHP changed.
- [ ] Confirm the working tree contains no scan artifacts or generated reports.

---

## 14. Definition of done

- The Scanners page shows OWASP ZAP and Nmap in row 1 and Nuclei in row 2, after Burp Suite when present.
- Nuclei JSONL/JSON import works offline and creates Pending findings from real Nuclei output.
- Live Nuclei scanning works when the executable is installed; otherwise it fails clearly and import remains available.
- Only the single authorized URL is scanned with the fixed safe template tags, bounded timeout, rate limit, no redirects, and no Interactsh.
- Arbitrary templates, flags, headers, proxies, target lists, DAST/fuzzing/headless/code templates, private targets, and credentials are blocked.
- Reports are preserved only when complete and valid; failures never expose partial output.
- A completed zero-result scan is represented honestly and does not fabricate findings.
- No database, migrations, or new dependencies were added.
- Existing ZAP, Nmap, and Burp behavior remains unchanged.
- Backend and frontend tests pass, and the frontend builds.
- README/config/env/.gitignore documentation is updated, and this guide is committed at the repository root.
