# SSLyze live scanning: implementation guide for coding agents

## 1. Goal

Add **live, server-side SSLyze TLS scanning** and **SSLyze JSON import** to GAUGE with the same user experience, safety checks, persistence, naming, API style, dispatch pattern, testing style, and documentation standards as the existing OWASP ZAP, Nmap, and Nuclei scanners.

SSLyze is a **command-line, CLI-centric** TLS/SSL configuration scanner. Unlike Burp Suite, it does not require a desktop application, GUI interaction, or a commercial license. It fits GAUGE's existing server-side CLI scanner architecture.

The new **SSLyze** card must be added to the Scanners page without replacing, reordering, or redesigning the existing cards.

### Required frontend result

`frontend/src/app/pages/Scanners.tsx` currently contains this two-column grid:

```tsx
<div className="tool-grid">
  <section className="panel tool-card" aria-labelledby="zap-card">...</section>
  <section className="panel tool-card" aria-labelledby="nmap-card">...</section>
  <section className="panel tool-card" aria-labelledby="nuclei-card">...</section>
</div>
```

`.tool-grid` is `grid-template-columns: repeat(2, minmax(0, 1fr))` on desktop (`frontend/src/styles/app.css`), so OWASP ZAP and Nmap occupy row 1, and Nuclei occupies the first card in row 2.

Add the SSLyze card **immediately after the Nuclei `<section>` and before the closing `</div>` of `.tool-grid`**:

```tsx
<section className="panel tool-card" aria-labelledby="sslyze-card">
  <div className="panel-head-row">
    <h2 id="sslyze-card" className="panel-title mono">
      SSLyze
    </h2>
    <div className="badge-stack">
      <Badge className={importTool === 'SSLyze' ? 'status-pending' : 'status-confirmed'}>
        {importTool === 'SSLyze' ? 'Importing' : 'Import ready'}
      </Badge>
      <Badge className={sslyzeScanning ? 'status-pending' : 'status-confirmed'}>
        {sslyzeScanning ? 'Scanning' : 'Scan ready'}
      </Badge>
    </div>
  </div>
  <p className="muted">TLS/SSL configuration, certificate, and protocol checks.</p>
  <dl className="side-list">
    <div><dt>Imports</dt><dd className="mono">{sslyzeScans.length}</dd></div>
    <div><dt>Last import</dt><dd className="mono">{lastImport(sslyzeScans)}</dd></div>
    <div><dt>Results</dt><dd className="mono">{sslyzeScans.reduce((n, s) => n + (s.issueCount ?? 0), 0)}</dd></div>
  </dl>
  <p className="muted mono hint">sslyze --json_out report.json --certinfo --tlsv1_2 --tlsv1_3 &lt;authorized host&gt;:443</p>
  <div className="verdict-actions">
    <button type="button" className="btn btn-primary" onClick={() => setImportTool('SSLyze')}>
      <FileJson size={16} aria-hidden="true" /> Import SSLyze JSON
    </button>
  </div>
  <p className="muted">
    Run a live server-side SSLyze TLS scan on an authorized target, then import results.
  </p>
  <button
    type="button"
    className="btn btn-outlined"
    disabled={!canMutate || !selectedAssessment}
    title={!selectedAssessment ? 'Select an assessment in the sidebar first.' : 'Run a live SSLyze TLS scan.'}
    onClick={() => setLiveSslyzeOpen(true)}
  >
    <ScanLine size={16} aria-hidden="true" /> Run scan
  </button>
</section>
```

The required desktop card order after this implementation is:

1. OWASP ZAP
2. Nmap
3. Nuclei
4. SSLyze

At `max-width: 720px` the grid collapses to one column.

Add the state and dialog wiring:

```tsx
const [liveSslyzeOpen, setLiveSslyzeOpen] = useState(false);
const [sslyzeScanning, setSslyzeScanning] = useState(false);
const sslyzeScans = scans.filter((s) => s.tool === 'SSLyze');
```

```tsx
{liveSslyzeOpen && selectedAssessment ? (
  <LiveSslyzeDialog
    assessment={selectedAssessment}
    targets={targets}
    canMutate={canMutate}
    previewSslyze={previewSslyze}
    importSslyze={importSslyze}
    onRunningChange={setSslyzeScanning}
    onClose={() => {
      setLiveSslyzeOpen(false);
      setSslyzeScanning(false);
    }}
  />
) : null}
```

Also update the page header, page description, scan table counts, tool filter, empty state, scan-detail action, and import modal to understand SSLyze. Do **not** disable the Run scan button because `authorized` is false; the server rejects unauthorized or out-of-scope targets. Keep the existing OWASP ZAP, Nmap, and Nuclei cards intact.

### Product truth: CLI-centric, no desktop app or license

SSLyze is a Python TLS scanner with a command-line interface. It is installed and invoked like Nuclei or Nmap:

- No GUI, desktop app, browser, Burp license, or running daemon is required.
- Live scanning requires the `sslyze` executable (or a configured executable path) on the server.
- Manual **Import SSLyze JSON** always works without SSLyze installed.
- Tests must use a fake executable and fixture JSON. Tests must never require SSLyze, Python packages, or network access.

### Run-first availability rule (do not preemptively throw "not installed or cannot run")

Live scanners must run the scan before reporting that SSLyze is not available. Advance detection/health checks can transiently fail or produce false negatives (the executable path is still being configured, a probe times out, or a prior request hits a server timeout). Showing an unavailable error before the user runs the scan can falsely block or mislead the user even though an actual scan attempt succeeds.

This rule matches the current Nuclei dialog behavior and the Burp guide:

- `GET /api/v1/sslyze/health` remains available for diagnostics/status, but the frontend must **not** call/use it to preemptively show the unavailable warning, disable the scan flow, or prevent the user from clicking **Run scan**.
- Let the user fill in the target, confirm authorization, and start the scan.
- Show `"SSLyze is not installed or cannot run. Manual SSLyze JSON import is still available."` only after the scan actually fails because the SSLyze executable is missing, cannot run, or the server cannot start it.
- If the scan succeeds, never show the unavailable message even if an earlier health probe failed or reported unavailable.
- Keep manual SSLyze JSON import available regardless.

---

## 2. Repository facts: preserve these invariants

### Build on OWASP ZAP, Nmap, and Nuclei, do not invent a new architecture

| Existing shared piece | SSLyze counterpart or reuse |
|---|---|
| `backend/routes/api.php` | Add a separate `/api/v1/sslyze/*` group. Do not change `/api/v1/scans`, `/api/v1/nmap/*`, or `/api/v1/nuclei/*`. |
| `ScanController` / `NmapScanController` / `NucleiScanController` | `SslyzeScanController`, cloned, returning `202`, `404`, `409`, `422`, and `500` consistently. |
| `StartZapScanRequest` / `StartNmapScanRequest` / `StartNucleiScanRequest` | `StartSslyzeScanRequest`, same Laravel validation conventions. |
| `ZapScanner` / `NmapScanner` / `NucleiScanner` | `SslyzeScanner` for the CLI workflow. |
| `ScanStore` / `NmapScanStore` / `NucleiScanStore` | `SslyzeScanStore` with SSLyze-specific filenames; do not reuse ZAP, Nmap, or Nuclei filenames. |
| `ZapScanDispatcher` / `NmapScanDispatcher` / `NucleiScanDispatcher` | `SslyzeScanDispatcher`; do not dispatch a ZAP, Nmap, or Nuclei command. |
| `RunZapScan` / `RunNmapScan` / `RunNucleiScan` | `RunSslyzeScan`. |
| `ScanResource` / `NmapScanResource` / `NucleiScanResource` | `SslyzeScanResource`. |
| `backend/config/scanner.php` | Add `scanner.sslyze`; reuse shared `dispatch` and `scans.disk` only. |
| `backend/.env.example` | Document only `SSLYZE_*` variables that are actually implemented. |
| `ScanScopeValidator` | Reuse, with a separate policy key for `SSLYZE_ALLOW_PRIVATE`. Never bypass it. |
| `LiveNucleiDialog` / `LiveNmapDialog` | `LiveSslyzeDialog`, cloning polling, accessibility, authorization, and the run-first availability pattern (do not warn from health before the scan runs). |
| `scannerApi.ts` | Add `startSslyzeScan`, `getSslyzeScan`, `fetchSslyzeReport`, `sslyzeHealth`, and SSLyze types. |
| `parseZapReport` / `parseNmapReport` / `parseNucleiReport` | Add `parseSslyzeReport`; leave existing parsers unchanged. |
| `previewZap` / `importZap` / `previewNuclei` / `importNuclei` | Add `previewSslyze` / `importSslyze`, following Nuclei's pending-finding behavior. |
| `types.ts` | Add `'SSLyze'` to `ScanTool` and `SOURCES`; keep existing fields. |
| `Findings.tsx` | Update the scanner-rule detail label so SSLyze shows `SSLyze check` (never `ZAP plugin`). |
| `repository.ts` | No new persistence. |

### Current persistence: no database

- Assessments, targets, scans, recon, findings, verification, remediation, checklists, activity, snapshots, and reports are stored in the browser `Workspace` under **`gauge.workspace.v1`**.
- There are no Laravel migrations, Eloquent models, or database tables for GAUGE assessments/findings. **Do not add a database for this task.**
- Backend scan artifacts are files under `backend/storage/app/scans/{id}`. SSLyze uses the shared scans disk with its own files.
- SSLyze artifacts are:

```text
backend/storage/app/scans/{id}/request.json
backend/storage/app/scans/{id}/status.json
backend/storage/app/scans/{id}/report.json
backend/storage/app/scans/{id}/sslyze.log
```

- Per-scan temporary execution files may live under `backend/storage/app/sslyze-runs/{id}` and must be deleted after the scan. Add `/backend/storage/app/sslyze-runs/` to `.gitignore` if that directory is used.
- `.gitignore` already ignores `/backend/storage/app/scans/*`; do not commit scan artifacts.

### SSLyze import model

`previewSslyze(assessmentId, text)` returns:

```ts
{
  total: number;
  newCount: number;
  duplicateCount: number;
  bySeverity: Record<Severity, number>;
}
```

`importSslyze(assessmentId, fileName, text)` returns the existing `ImportResult`:

```ts
{
  findingsCreated: number;
  skipped: number; // duplicates already present in this assessment
  scanId: string;
}
```

`importSslyze` must:

- call `parseSslyzeReport(text)`;
- create a `Scan` with `tool: 'SSLyze'`, `status: 'completed'`, `sourceFile`, `rawOutput: text`, `alertCount: 0`, `findingCount`, `hostCount`, `openPortCount: 0`, and `issueCount`;
- preserve the original JSON byte-for-byte in `Scan.rawOutput`;
- create **Pending** findings only, never `Confirmed`, `Rejected`, or `Fixed`;
- map SSLyze result severities to GAUGE severities (`Critical`, `High`, `Medium`, `Low`, `Informational`);
- set `pluginId` to the stable SSLyze rule ID (for example `certificate-validation`, `tls-1-0-enabled`);
- de-duplicate by `source + ruleId + endpoint` against the assessment's existing SSLyze findings;
- add activity and a score snapshot when findings were created;
- save through `repository.saveWorkspace`.

SSLyze import does **not** modify recon in this task. Do not invent an `endpoint` recon kind or change the existing recon tables. If endpoint recon is desired later, implement it as a separate, tested feature.

---

## 3. Safety requirements: match or strengthen ZAP, Nmap, and Nuclei

1. **Explicit human authorization.** Require `confirm_authorized` on every scan. The UI must require the checkbox "I am authorized to test this target and have permission to run this scan." A boolean in a JSON body is not proof of authorization; it must come from a real user action.
2. **Server-side scope enforcement.** Re-run `ScanScopeValidator` in Laravel. Never trust frontend checks, `assessment_id`, `target_id`, or client-provided target scope. The authoritative scope still lives in the frontend today; be honest about that limitation.
3. **One authorized URL only.** Scan only the single validated HTTP(S) URL. Never pass target lists, IP ranges, CIDRs, ASNs, host files, or arbitrary input files to SSLyze. Do not scan discovered hosts or follow redirects to new targets.
4. **Fixed TLS profile.** Do not expose a profile selector that can widen scan scope. Use only the fixed, bounded SSLyze 7 TLS scan flag list (the legacy `--regular` shortcut was removed in SSLyze 5.0). Never expose arbitrary SSLyze flags, extra targets, proxy options, or plugin lists from the request.
5. **No intrusive mode in this task.** SSLyze performs TLS handshakes and bounded protocol/certificate checks; do not add web-content fuzzing, brute force, credential testing, or arbitrary HTTP requests. Keep the profile TLS-focused.
6. **Private target policy.** Add a separate `SSLYZE_ALLOW_PRIVATE` setting and pass its policy key to `ScanScopeValidator`. Do not silently reuse `ZAP_ALLOW_PRIVATE`, `NUCLEI_ALLOW_PRIVATE`, or any other scanner policy. Private, loopback, link-local, and reserved targets are blocked unless explicitly enabled for development.
7. **No credentials, headers, cookies, or proxies.** Do not accept custom headers, cookies, basic-auth, client certificates, proxies, or environment variables from the request. SSLyze runs unauthenticated. Reject URLs with embedded credentials, query strings, or fragments in logs; log only scheme + host + port.
8. **No injection.** Use Symfony `Process` with an **argv array**, not `Process::fromShellCommandline`, `exec`, `shell_exec`, `system`, `passthru`, or a concatenated shell command. Pass the target as a separate argv value derived from the validated URL host and port. Reject invalid hosts, spaces, leading `-`, and shell metacharacters before starting the process.
9. **Safe executable resolution.** Resolve `SSLYZE_PATH`, then `sslyze` / `sslyze.exe` on PATH. Never accept an arbitrary executable, working directory, Python module, or environment from the scan request. Bound `sslyze --version` (or equivalent supported version probe).
10. **Timeouts and cleanup.** Bound total process time (`scanner.sslyze.timeout`, env `SSLYZE_TIMEOUT`, conservative default 300 seconds), set an idle timeout, stop the process tree if supported, call `$process->stop(0)` in `finally`, close pipes, delete per-scan temp directories, release locks, and always write a terminal status. A timeout or partial JSON report must **not** produce `report_available: true`.
11. **Concurrency.** Use a non-blocking `.sslyze.lock` under the scans disk. One SSLyze scan at a time. Do not interfere with `.zap.lock`, `.nmap.lock`, or `.nuclei.lock`. Return a terminal `failed` status with "Another SSLyze scan is already running." Release the lock in `finally`.
12. **Output validation.** Bound `sslyze.log`, process output, JSON report size, and extracted string lengths. Reject malformed JSON, missing required result fields, empty/non-completed scans, and oversized reports. Preserve raw output exactly only after validation. Do not silently rewrite scanner output.
13. **No hidden widening.** Do not change `SCAN_DISPATCH`, `SCAN_DISK`, `ZAP_*`, `NMAP_*`, or `NUCLEI_*` settings. Every new `SSLYZE_*` setting needs code, `.env.example`, tests, and README documentation.
14. **Human verification remains unchanged.** SSLyze may create Pending findings only. It cannot set Confirmed, Rejected, Fixed, verdict notes, remediation status, or scores. AI remains advisory. Score remains `100 - weights of Confirmed findings that are not Fixed`.

---

## 4. Recommended backend contract

### Routes

Keep existing routes untouched:

```php
Route::prefix('v1/sslyze')->group(function (): void {
    Route::get('/health', [SslyzeScanController::class, 'health']);

    Route::post('/scans', [SslyzeScanController::class, 'store'])
        ->middleware('throttle:20,1');

    Route::get('/scans/{id}', [SslyzeScanController::class, 'show'])
        ->where('id', '[0-9A-HJKMNP-TV-Z]{26}')
        ->name('sslyze.scans.show');

    Route::get('/scans/{id}/report', [SslyzeScanController::class, 'report'])
        ->where('id', '[0-9A-HJKMNP-TV-Z]{26}')
        ->name('sslyze.scans.report');
});
```

Use the same middleware and permission conventions as Nuclei:

- health: `permission:scans.view`
- store: `permission:scans.run`, `throttle:20,1`
- show: `permission:scans.view`
- report: `permission:reports.view`

### `POST /api/v1/sslyze/scans`

Request:

```json
{
  "url": "https://authorized.example",
  "profile": "tls",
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
- `profile`: optional; only `tls` is valid. Default `tls`. Reject anything else with `422`.
- `confirm_authorized`: required and accepted.
- `target`: optional array; pass to `ScanScopeValidator` unchanged.
- Call `ScanScopeValidator::validate($url, $target, 'scanner.sslyze.allow_private_targets')`.
- Create the job with `url`, `profile: 'tls'`, assessment/target identifiers, target name, target scope, and request time.
- Dispatch through `SslyzeScanDispatcher`.
- If dispatch fails, mark the job `failed` with a clear message and return `500`.
- Return `202` with `SslyzeScanResource`.

### Status

`GET /api/v1/sslyze/scans/{id}` returns `200` with `data`, or `404`:

```ts
export interface SslyzeScanStatus {
  id: string;
  status: 'pending' | 'running' | 'completed' | 'failed';
  progress: number;
  message: string;
  url: string;
  profile: 'tls' | string;
  assessment_id?: string | null;
  target_id?: string | null;
  target_name?: string | null;
  report_available: boolean;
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

`report_available` is `false` until the output is validated and saved. `completed` with zero findings is valid and must write a valid `report.json` (for example a completed SSLyze server result with no issues).

### `GET /api/v1/sslyze/scans/{id}/report`

- `404` when the scan does not exist.
- `409` unless `status === 'completed'` and `report_available === true`.
- `200` with `Content-Type: application/json` and `Content-Disposition: inline; filename="gauge-sslyze-{id}.json"`.
- Return the preserved JSON bytes unchanged. Do not reserialize or reformat the report.
- The frontend may send `Accept: application/json`.

### `GET /api/v1/sslyze/health`

```ts
export interface SslyzeScannerHealth {
  installed: boolean;
  path?: string | null;
  version?: string | null;
  dispatch?: string;
  timeout?: number;
  profile?: 'tls';
  private_targets_allowed?: boolean;
}

export interface SslyzeHealthResponse {
  ok: boolean;
  sslyze?: SslyzeScannerHealth;
}
```

This endpoint is diagnostic only. Do not leak environment secrets or arbitrary filesystem paths beyond the resolved executable metadata. A false/unavailable result must not cause the frontend to preemptively warn or block before the user attempts a scan (see the run-first availability rule in section 1).

---

## 5. Backend file structure

```text
backend/app/Http/Controllers/Api/V1/SslyzeScanController.php
backend/app/Http/Requests/StartSslyzeScanRequest.php
backend/app/Http/Resources/SslyzeScanResource.php
backend/app/Services/Scanning/SslyzeScanner.php
backend/app/Services/Scanning/SslyzeScanStore.php
backend/app/Services/Scanning/SslyzeScanDispatcher.php
backend/app/Console/Commands/RunSslyzeScan.php
backend/tests/Feature/SslyzeScanTest.php
backend/tests/Feature/SslyzeScannerTest.php
backend/tests/Feature/SslyzeScanStoreTest.php
backend/tests/Feature/SslyzeScanDispatcherTest.php
backend/tests/Feature/RunSslyzeScanTest.php
backend/tests/Fixtures/sslyze-report.json
```

### `SslyzeScanStore`

Clone `NucleiScanStore`, replacing Nuclei files and limits:

- `request.json`, `status.json`, `report.json`, `sslyze.log`.
- Atomic JSON writes using a temporary file plus rename.
- `reportJson()`, `writeReportJson()`, `hasReport()` only touch `report.json`.
- `limitLog()` uses `scanner.sslyze.max_log_lines`.
- Validate ULID IDs before building paths.
- Do not let any caller choose a filename or directory.

### `SslyzeScanDispatcher`

Clone the Nuclei dispatcher:

- `background`: start `php artisan sslyze:scan {id}` detached.
- `sync`: run the scanner inline.
- Unknown dispatch mode: fail clearly.
- Never dispatch `zap:scan`, `nmap:scan`, or `nuclei:scan`.

### `RunSslyzeScan`

```php
protected $signature = 'sslyze:scan {id}';
```

Resolve `SslyzeScanner`, run it, and return a non-zero exit code when the scanner fails. Laravel auto-discovers console commands.

### `SslyzeScanner`

`SslyzeScanner::run(string $id): bool`:

1. Read `request.json`; return `false` if missing.
2. Acquire `.sslyze.lock` non-blockingly; fail the status if another scan is running with "Another SSLyze scan is already running."
3. Update `status: running`, `progress: 3`, and a starting message ("Preparing SSLyze...").
4. Resolve the executable:
   - `SSLYZE_PATH` if configured;
   - otherwise `sslyze` / `sslyze.exe` on PATH;
   - validate the path is a file and executable;
   - if missing, fail with: "SSLyze is not installed. Set SSLYZE_PATH or install SSLyze and make sslyze available on PATH."
5. Read and validate the URL:
   - require HTTP(S), valid host/hostname/IP, bounded length;
   - reject embedded credentials, fragments, and invalid ports;
   - derive the target as `host:port`: explicit URL port if present, otherwise `443` for `https` and `80` for `http`;
   - for IPv6, use bracketed host notation `[addr]:port`;
   - log only sanitized scheme/host/port, never query strings, fragments, or credentials;
   - never pass the full URL or query string to SSLyze.
6. Build the fixed argv array:

```php
$arguments = [
    $sslyzePath,
    '--json_out', $reportPath,
    ...self::SCAN_FLAGS,
    $target,
];
```

Do not add arbitrary flags. Validate that the installed SSLyze version supports these flags; if support differs, update the implementation and tests rather than accepting request flags.

7. Create `backend/storage/app/sslyze-runs/{id}` and set `$reportPath` to `report.json` inside it. Ensure the directory is created safely and never derive it from user input.
8. Update `progress: 15`, message "Running TLS configuration checks...", and log a sanitized command summary (fixed flags plus `host:port`).
9. Execute with Symfony `Process`:

```php
$process = new Process($arguments, base_path(), $this->environment());
$process->setTimeout($timeout);
$process->setIdleTimeout($timeout);
```

Capture output into the bounded log. In `finally`, stop the process if still running and release pipes.

10. If the process exits non-zero, fail even if a report file exists. Do not expose partial output.
11. If the process exits zero:
    - require `report.json` to exist;
    - enforce `scanner.sslyze.max_report_bytes` (default 10 MiB);
    - validate the report JSON (see below);
    - write the validated bytes unchanged to the store and set `report_available: true`.
12. Update `completed`, `progress: 100`, `message`, `finished_at`. Log a summary.
13. On any exception: update `failed`, `progress: 100`, sanitized `error`, `finished_at`, keep `report_available: false`, and do not write a report.
14. In `finally`, delete the temp directory and release the lock. Never leave a non-terminal status.

Use `Process` with an argv array. Do not use a shell command, a batch file, or string concatenation. On Windows, use the same process-termination conventions as `NucleiScanner` if a timeout occurs.

### Report validation

`analyzeReport(string $report): array` (backend validation; keep the full issue mapping in the frontend parser):

- Reject if `strlen($report) > scanner.sslyze.max_report_bytes`.
- `json_decode($report, true)`; reject on JSON error.
- Require a JSON object containing a `server_scan_results` array with at least one entry.
- For each server scan result:
  - require `server_location` with a non-empty `hostname` (or host) and valid numeric `port`;
  - require `connectivity_status` to be a non-empty string;
  - reject or fail the scan if `connectivity_status !== 'COMPLETED'` (or if a `connectivity_error_trace` indicates the TLS scan could not connect). Do not mark a failed connection as a completed scan report.
  - require `scan_result` to be an object or null; if null for a non-completed scan, reject it.
- Do not silently rewrite the JSON. Preserve the report bytes unchanged after validation.
- Bound log lines with `scanner.sslyze.max_log_lines`.

If a valid scan completes with zero findings, the JSON report is still preserved and `completed` is valid. The frontend import then records a completed zero-result scan.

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
- SSLyze caller: `scanner.sslyze.allow_private_targets`, hint `SSLYZE_ALLOW_PRIVATE`.

Do not weaken domain, IP, exclusion, authorization-window, or private-address checks. Do not accept a URL from SSLyze output as a new target.

---

## 7. Frontend `scannerApi` additions

Add types and functions to `frontend/src/lib/scannerApi.ts`:

```ts
export type SslyzeScanProfile = 'tls';

export interface StartSslyzeScanPayload {
  url: string;
  profile?: SslyzeScanProfile;
  assessment_id?: string;
  target_id?: string;
  target?: LiveScanTarget;
  confirm_authorized: boolean;
}

export async function startSslyzeScan(payload: StartSslyzeScanPayload): Promise<SslyzeScanStatus>
export async function getSslyzeScan(id: string): Promise<SslyzeScanStatus>
export async function fetchSslyzeReport(id: string): Promise<string>
export async function sslyzeHealth(): Promise<SslyzeHealthResponse>
```

Requirements:

- Reuse `apiUrl`, `requestJson`, `unwrap`, `errorMessage`, and the existing polling conventions.
- `fetchSslyzeReport` sends `Accept: application/json` and returns `response.text()` so the raw JSON is preserved.
- `sslyzeHealth` calls `/api/v1/sslyze/health` and is for diagnostics only; do not gate the dialog on it.
- Do not send executable paths, flags, proxy settings, or extra arguments from the browser.

---

## 8. `LiveSslyzeDialog`: clone Nuclei/ZAP, replace output semantics

Create `frontend/src/app/components/LiveSslyzeDialog.tsx` by cloning the current `LiveNucleiDialog.tsx` and `LiveNmapDialog.tsx`. Match their focus handling, Escape behavior, status polling, authorization, and buttons, but use the **run-first availability pattern**:

- Do **not** call the health check on open to show an unavailable warning.
- Do **not** preemptively render `"SSLyze is not installed or cannot run..."` or disable the scan because detection failed.
- Let the user attempt the scan; only show the unavailable guidance after a failed scan result whose error indicates SSLyze is missing/cannot run.

### Required fields

- Assessment target select.
- Target URL input.
- Read-only profile line: "TLS configuration scan: certificate chain, protocol versions, cipher suites, and known TLS issues."
- Authorization checkbox: "I am authorized to test this target and have permission to run this scan."
- No pre-scan unavailable warning (see run-first availability rule).
- Start scan button, disabled when running, unauthorized, or no URL.
- Status/progress/log area.
- On completion: result counts, report availability, preview, import button, or "Record scan" for a valid zero-finding scan.

There is no profile selector and no "active scan" checkbox in the first implementation.

### Error handling and unavailable message

Add a helper that maps a failed scan/start error to user-facing text:

```ts
const SSLYZE_UNAVAILABLE_MESSAGE =
  'SSLyze is not installed or cannot run. Manual SSLyze JSON import is still available.';

function scanFailureText(message: string): string {
  return /sslyze.*not installed|not installed.*sslyze|cannot run/i.test(message)
    ? SSLYZE_UNAVAILABLE_MESSAGE
    : message;
}
```

Use `scanFailureText` for `startSslyzeScan` errors and terminal failed scan errors. If the scan succeeds, never show the unavailable message.

### `runScan`

```ts
const started = await startSslyzeScan({
  url: targetUrl.trim(),
  profile: 'tls',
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

Poll `getSslyzeScan` every 1.5-2 seconds. Stop on `completed` or `failed`, on unmount, or after a bounded client-side deadline. Do not poll forever.

### `confirmImport`

1. Fetch the report with `fetchSslyzeReport(scanId)`.
2. Call `previewSslyze(assessment.id, text)`.
3. Show the finding count/severity preview.
4. On confirm, call `importSslyze(assessment.id, 'live-sslyze-{scanId}.json', text)`.
5. Close the dialog and let the existing toast/activity behavior report the result.

For a valid completed report with zero findings, show a message such as "Scan completed — 0 TLS findings were reported for this target. You can record this completed zero-result scan." and allow "Record scan" to call `importSslyze` with the report so the scan is recorded without findings.

Never auto-confirm findings. Never offer a "create findings" checkbox; SSLyze results are the findings.

### Scanner page rendering

Update `Scanners.tsx` so SSLyze scans are renderable:

```tsx
type Tool = 'ZAP' | 'Nmap' | 'Nuclei' | 'SSLyze';
```

```tsx
const sslyzeScans = scans.filter((s) => s.tool === 'SSLyze');
```

- Add `SSLyze` to the tool filter.
- Update `formatScanCounts` for SSLyze, for example `${s.issueCount ?? s.findingCount} results · ${s.findingCount} findings`.
- For the scan detail action, SSLyze should link to findings (like ZAP and Nuclei), not recon.
- Update the page description and empty state to include SSLyze.
- Keep import modal branches explicit; do not let SSLyze fall through to Nmap XML or Nuclei JSONL parsing.

---

## 9. SSLyze JSON parser and import

Add to `frontend/src/data/parsers.ts`:

```ts
export interface SslyzeResult {
  ruleId: string;
  title: string;
  severity: Severity;
  host: string;
  port: number;
  endpoint: string;
  description?: string;
  evidence: string;
  reference?: string;
  fix?: string;
}

export interface SslyzeReport {
  results: SslyzeResult[];
  duplicates: number;
}
```

### `parseSslyzeReport(text)`

- Treat all input as untrusted. Trim the text; empty text returns `{ results: [], duplicates: 0 }`. The manual import modal must reject empty files before calling the parser.
- `JSON.parse(text)`; reject invalid JSON with a friendly error: "That file is not valid SSLyze JSON."
- Require a JSON object with a `server_scan_results` array. Reject missing/empty `server_scan_results` with a friendly error such as "That file does not contain an SSLyze server scan result."
- Support the installed SSLyze JSON schema defensively; verify common fields against a real fixture for the implemented SSLyze version and reject unknown shapes clearly rather than silently producing false findings.
- For each `server_scan_result`:
  - Read `server_location.hostname` (fallback `server_location.host`) and `server_location.port`.
  - Read `connectivity_status`; only completed scans produce findings. Reject a report with no completed scan result with a friendly error.
  - Build `endpoint` consistently as `${host}:${port}` (bracketed host for IPv6). Use that same endpoint for dedupe and `Finding.endpoint`.
  - Read `scan_result` checks from the SSLyze JSON. Map only original SSLyze evidence into GAUGE findings; do not invent a vulnerability when a check is disabled/error/unknown.
- Reject malformed structures (non-object check results, invalid cipher names, non-string values) with friendly errors or skip only explicitly optional metadata.
- De-duplicate within the report by `ruleId + endpoint`, counting duplicates and keeping the first result. Merge repeated evidence if needed rather than emitting duplicates.
- Do not render HTML from any field. Treat all fields as plain text and bound evidence to 4 KiB per finding.

### Result mapping

Use stable rule IDs in `pluginId`, plain titles, and conservative severity mapping. The exact SSLyze JSON keys must be verified against the installed version, but the intended mapping is:

| SSLyze condition | Rule ID | GAUGE title | Severity |
|---|---|---|---|
| Certificate chain validation error (expired, untrusted, incomplete, invalid) | `certificate-validation` | `TLS certificate validation failed` | `High` |
| Leaf certificate does not match hostname | `certificate-hostname-mismatch` | `TLS certificate hostname mismatch` | `High` |
| SSL 2.0 supported | `ssl-2-supported` | `SSL 2.0 is enabled` | `High` |
| SSL 3.0 supported | `ssl-3-supported` | `SSL 3.0 is enabled` | `High` |
| TLS 1.0 supported | `tls-1-0-supported` | `TLS 1.0 is enabled` | `Medium` |
| TLS 1.1 supported | `tls-1-1-supported` | `TLS 1.1 is enabled` | `Medium` |
| Weak cipher suite accepted (NULL, EXPORT, ANON, RC4, 3DES/DES, MD5) | `weak-cipher-suites` (optionally suffix protocol) | `Weak TLS cipher suites accepted` | `High` for NULL/EXPORT/ANON, `Medium` for RC4/3DES/DES |
| TLS compression enabled | `tls-compression` | `TLS compression is enabled` | `Medium` |
| Heartbleed vulnerability | `heartbleed` | `Heartbleed vulnerability detected` | `Critical` |
| ROBOT vulnerability | `robot-attack` | `ROBOT attack vulnerability detected` | `High` |
| OpenSSL CCS injection vulnerability | `openssl-ccs-injection` | `OpenSSL CCS injection vulnerability detected` | `High` |

Rules for mapping:

- TLS 1.2 and TLS 1.3 support are expected and must not create findings by themselves.
- Do not emit a finding for a check whose status is not completed or whose result says it was not tested.
- One finding per rule ID per endpoint is enough; include affected protocol names, cipher names, trust-store errors, or hostname detail in `evidence`.
- Do not duplicate HTTP content findings owned by ZAP; this first implementation is TLS/SSL focused.
- Empty valid results (all checks pass) are valid: return `{ results: [], duplicates: 0 }`.

### Evidence assembly

For each finding, build bounded evidence:

```text
Target: <host>:<port>
Check: <sslyze check name / rule ID>
Detail: <concise scanner detail or affected values>
```

Cap the evidence at 4 KiB. Preserve the full JSON report in `Scan.rawOutput`. Do not include secrets or raw request/response bodies.

### `previewSslyze(assessmentId, text)`

- Parse the report.
- Build the existing dedupe key from current findings with `source === 'SSLyze'`:
  `source|ruleId|endpoint`.
- Return `total`, `newCount`, `duplicateCount`, and `bySeverity`.
- Bound any preview list so a huge report cannot freeze the dialog.

### `importSslyze(assessmentId, fileName, text)`

- Parse and de-duplicate against existing SSLyze findings in the selected assessment.
- Create one `Finding` per new result:

```ts
{
  id: nextId('F-', current.findings),
  assessmentId,
  severity,
  status: 'Pending',
  title,
  endpoint,
  source: 'SSLyze',
  date: todayISO(),
  evidence,
  description,
  reference,
  fix: fix ?? 'Renew or correct the TLS configuration and retest the endpoint with SSLyze.',
  ai: '',
  pluginId: ruleId,
}
```

- Create the `Scan` described in section 2, including `hostCount` from the number of scanned server endpoints (normally 1), `openPortCount: 0`, and `issueCount` from the parsed results.
- Prepend the scan, append findings, add activity "Imported SSLyze report", and append a score snapshot only when findings were created.
- Toast a useful summary and return `ImportResult`.
- If the report is valid with zero findings, create a completed `Scan` with zero issues and no findings.
- Never create Confirmed findings and never change existing findings.
- Do not modify recon.

### Findings detail label

`frontend/src/app/pages/Findings.tsx` renders `pluginId` in the Details sidebar. Extend the source-based label so SSLyze does not display "ZAP plugin":

```tsx
const ruleLabel =
  selected.source === 'OWASP ZAP'
    ? 'ZAP plugin'
    : selected.source === 'Nuclei'
      ? 'Nuclei template'
      : selected.source === 'SSLyze'
        ? 'SSLyze check'
        : 'Scanner rule';
```

Render the `pluginId` row only when `pluginId` is non-empty, using `ruleLabel` as the `<dt>`.

### Manual import modal

Update `Scanners.tsx`:

- Extend `Tool` to include `'SSLyze'`.
- `accept` for SSLyze: `.json,application/json`.
- Title: "Import SSLyze JSON".
- Add hint text: `sslyze --json_out report.json --certinfo --tlsv1_2 --tlsv1_3 <authorized host>:443`.
- On file load:
  - reject empty files with "That file is empty.";
  - call `previewSslyze(selectedAssessment?.id ?? '', text)`.
- Render an SSLyze preview with total/new/duplicate counts and severity breakdown.
- On import, call `importSslyze(selectedAssessment.id, file.name, file.text)`.
- Do not offer "create findings" for SSLyze; findings are the point of the import.

---

## 10. Configuration, environment, and documentation

### `backend/config/scanner.php`

Add an SSLyze block after Nuclei:

```php
'sslyze' => [
    'path' => env('SSLYZE_PATH'),

    'timeout' => (int) env('SSLYZE_TIMEOUT', 300),

    'max_log_lines' => (int) env('SSLYZE_MAX_LOG_LINES', 300),

    'max_report_bytes' => 10 * 1024 * 1024,

    'allow_private_targets' => (bool) env('SSLYZE_ALLOW_PRIVATE', false),
],
```

Do not add arbitrary flags, proxy settings, custom headers, or target lists to config. The TLS profile is fixed.

### `backend/.env.example`

Add only implemented settings:

```ini
# --- GAUGE scanner (SSLyze) ---
# Leave SSLYZE_PATH empty to use sslyze / sslyze.exe on PATH.
SSLYZE_PATH=
SSLYZE_TIMEOUT=300
SSLYZE_MAX_LOG_LINES=300
# Allow scans of localhost / private ranges (development only).
SSLYZE_ALLOW_PRIVATE=false
```

### README updates

Update the README's scanner, API, environment, live-scan, and safety sections:

- Install SSLyze and make `sslyze` / `sslyze.exe` available on PATH, or set `SSLYZE_PATH`. SSLyze is a CLI Python tool; no GUI or license is required.
- SSLyze scans TLS configuration and certificates only; it is not a replacement for ZAP web application scanning or Nuclei template checks.
- Manual SSLyze JSON import works without SSLyze installed.
- New routes and example payloads.
- New env vars.
- Artifact layout (`report.json`, `sslyze.log`) and no-database persistence.
- Scope and authorization requirements, including the run-first availability rule for the live dialog.
- This guide file itself must be committed at the repo root, not under ignored `docs/`.

Add `/backend/storage/app/sslyze-runs/` to `.gitignore` if the scanner uses that temp directory.

Do not add a database, migrations, or new dependencies for this task.

---

## 11. Tests: implement with features, not a separate verification script

### Backend tests

Add feature tests mirroring the Nuclei tests.

`SslyzeScanTest.php`:

- health returns `ok: false` when SSLyze is missing, with a clear shape and no secrets;
- health returns `ok: true` and version when the executable is available;
- valid `tls` request returns `202`;
- invalid/missing `confirm_authorized` returns `422`;
- unknown profile (`safe`, `full`, arbitrary string) returns `422`;
- out-of-scope/excluded/expired target returns `422`;
- private target is blocked unless `SSLYZE_ALLOW_PRIVATE=true`;
- show returns `404` for unknown IDs;
- report returns `409` before completion;
- report returns `200` with JSON after completion;
- dispatch failure marks failed and returns `500`.

`SslyzeScannerTest.php` using a fake executable, like `NucleiScannerTest`:

- builds the exact safe argv: executable, `--json_out`, report path, the fixed SSLyze 7 scan flags, `host:port`;
- rejects URLs with embedded credentials, invalid hosts/ports, spaces, shell metacharacters, and leading `-`;
- derives `host:port` correctly for HTTPS default 443, HTTP default 80, explicit ports, and IPv6;
- succeeds on a valid SSLyze JSON report and preserves bytes unchanged;
- accepts a valid report with zero findings as completed;
- fails on non-zero exit even with a valid report;
- fails on timeout and leaves `report_available: false`;
- fails on missing report, malformed JSON, missing `server_scan_results`, empty results, non-completed connectivity status, oversized report, and invalid result structure;
- fails when the executable is missing;
- releases the lock and cleans the temp directory on success and failure;
- never leaks the full URL query string, fragment, or credentials into logs;
- refuses to run when another SSLyze scan holds `.sslyze.lock`;
- does not touch `.zap.lock`, `.nmap.lock`, or `.nuclei.lock`.

`SslyzeScanStoreTest.php`:

- ULID validation;
- atomic request/status writes;
- JSON report write/read;
- log cap uses `scanner.sslyze.max_log_lines`;
- no ZAP/Nmap/Nuclei filenames are touched.

`SslyzeScanDispatcherTest.php` / `RunSslyzeScanTest.php`:

- background vs sync;
- unknown dispatch mode fails;
- command runs the scanner and returns the right exit code.

### Frontend tests

- Parser: valid SSLyze JSON fixture, zero findings, invalid JSON, missing/empty `server_scan_results`, non-completed connectivity, malformed checks, severity mapping, rule IDs, dedupe, evidence cap, plain-text handling.
- `previewSslyze`: counts new vs duplicate and severity breakdown.
- `importSslyze`: Pending only, dedupe, raw JSON preserved, activity/snapshot when findings are created, `issueCount` set, zero-finding report creates a zero-result scan, `pluginId` set to rule ID.
- `scannerApi`: URL, method, headers, payload, unwrap, error messages; report fetch uses JSON Accept.
- `LiveSslyzeDialog`: requires authorization; does not show an unavailable warning before a scan is attempted (even if a health request would fail); shows unavailable guidance only after an actual scan failure; sends only safe profile fields; polls to completion; imports the report; handles zero findings, failed scans, and unavailable scans.
- `Scanners.tsx`: SSLyze card appears as the fourth card after OWASP ZAP, Nmap, and Nuclei; Run scan opens the dialog; import opens the SSLyze modal; filter/counts render; empty state mentions SSLyze; existing card order remains intact.
- `Findings.tsx` (or a focused helper test): SSLyze findings show `SSLyze check` for `pluginId`, ZAP shows `ZAP plugin`, Nuclei shows `Nuclei template`, and Nmap/unknown behavior remains unchanged.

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
2. Confirm the Scanners page shows row 1: OWASP ZAP, Nmap; row 2: Nuclei, SSLyze.
3. Without SSLyze installed, open the SSLyze dialog and confirm it does not show an unavailable warning before a scan is attempted, still allows clicking **Run scan**, and only after the scan fails shows the unavailable guidance; manual JSON import still works.
4. Import a known-good SSLyze JSON report:
   - preview counts and severity breakdown are correct;
   - findings are Pending;
   - raw JSON is preserved on the scan;
   - duplicate import is skipped;
   - SSLyze finding details show `SSLyze check` and the rule ID;
   - activity and snapshot update correctly;
   - recon is unchanged.
5. Install SSLyze, make `sslyze` available on PATH, and confirm `GET /api/v1/sslyze/health` reports the version.
6. Run a TLS scan against an authorized HTTPS target.
7. Confirm status polling reaches `completed`, report download works, preview/import works, and counts match.
8. Confirm a valid scan with zero findings completes and creates a zero-result scan record without fabricated findings.
9. Confirm a malformed report, non-zero exit, timeout, connectivity failure, or missing executable leaves a terminal failed status with no report.
10. Confirm a second concurrent SSLyze scan fails with "Another SSLyze scan is already running." and releases the lock on completion/failure.
11. Confirm private targets are blocked unless `SSLYZE_ALLOW_PRIVATE=true`.
12. Confirm the command contains no arbitrary host, URL path/query, proxy flag, credentials, extra arguments, or user-supplied SSLyze flags.
13. Confirm ZAP, Nmap, and Nuclei scans/imports still work unchanged.

---

## 13. Agent execution checklist

- [ ] Read `NMAP-DEV-SYSTEM-GUIDE.md` and `NUCLEI-DEV-SYSTEM-GUIDE.md` and follow their architecture and test style.
- [ ] Add `SSLyze` to `ScanTool` and `SOURCES`; add the SSLyze finding detail label.
- [ ] Add backend request/controller/resource/store/dispatcher/command/scanner.
- [ ] Add `/api/v1/sslyze/*` routes without touching existing routes.
- [ ] Implement only the fixed `tls` profile and exact argv allow-list.
- [ ] Extend `ScanScopeValidator` with the `scanner.sslyze.allow_private_targets` policy key; preserve ZAP/Nmap/Nuclei behavior.
- [ ] Add backend tests with a fake executable; never require SSLyze.
- [ ] Add frontend API, dialog, parser, preview/import, and card.
- [ ] Implement the run-first availability rule in `LiveSslyzeDialog` (no pre-scan warning; unavailable message only after a failed scan).
- [ ] Insert the card **immediately after the Nuclei section** inside `.tool-grid`; keep all existing cards unchanged.
- [ ] Update filter, counts, page text, empty state, scan detail, import modal, and Findings rule label.
- [ ] Update config, `.env.example`, README, `.gitignore`, and this guide.
- [ ] Run backend tests, frontend tests, and frontend build.
- [ ] Run Pint if PHP changed.
- [ ] Confirm the working tree contains no scan artifacts or generated reports.

---

## 14. Definition of done

- The Scanners page shows OWASP ZAP and Nmap in row 1 and Nuclei and SSLyze in row 2.
- SSLyze JSON import works offline and creates Pending findings from real SSLyze output.
- Live SSLyze scanning works when the CLI executable is installed; otherwise the scan attempt fails clearly and import remains available.
- The dialog never preemptively claims SSLyze is unavailable before a scan is attempted; it shows the unavailable message only after an actual failure.
- Only the single authorized host:port target is scanned with the fixed SSLyze 7 TLS scan flags, bounded timeout, and no arbitrary flags.
- Private targets, credentials, proxies, extra targets, and user-supplied flags are blocked.
- Reports are preserved only when complete and valid; failures never expose partial output.
- A completed zero-finding scan is represented honestly and does not fabricate findings.
- SSLyze finding details show `SSLyze check` with the stable rule ID, never `ZAP plugin`.
- No database, migrations, or new dependencies were added.
- Existing ZAP, Nmap, and Nuclei behavior remains unchanged.
- Backend and frontend tests pass, and the frontend builds.
- README/config/env/.gitignore documentation is updated, and this guide is committed at the repository root.
