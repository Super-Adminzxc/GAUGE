# Nmap live scanning: implementation guide for coding agents

## 1. Goal

Add a **live, server-side Nmap scan** to GAUGE with the same user experience, safety checks, persistence, naming, API style, dispatch pattern, testing style, and documentation standards as the existing live OWASP ZAP scan.

The Nmap card currently has manual XML import, but its **Run scan** button is disabled and says **Live scanning: not connected (needs backend)**. Implement Nmap live scanning; do **not** redesign GAUGE or replace its existing persistence.

### Required frontend result

In `frontend/src/app/pages/Scanners.tsx`, replace this current Nmap-card section:

```tsx
<p className="muted">Live scanning: not connected (needs backend)</p>
<button type="button" className="btn btn-outlined" disabled title="Server-side scanning is not connected yet.">
  <ScanLine size={16} aria-hidden="true" /> Run scan
</button>
```

with an enabled, wired button, following the OWASP ZAP card:

```tsx
<p className="muted">
  Run a live server-side Nmap scan on an authorized target, then import results.
</p>
<button
  type="button"
  className="btn btn-outlined"
  disabled={!canMutate || !selectedAssessment}
  title={!selectedAssessment ? 'Select an assessment in the sidebar first.' : 'Run a live Nmap scan.'}
  onClick={() => setLiveNmapOpen(true)}
>
  <ScanLine size={16} aria-hidden="true" /> Run scan
</button>
```

Add:

```tsx
const [liveNmapOpen, setLiveNmapOpen] = useState(false);
```

and, at the bottom beside `LiveScanDialog`, render a new dialog:

```tsx
{liveNmapOpen && selectedAssessment ? (
  <LiveNmapDialog
    assessment={selectedAssessment}
    targets={targets}
    canMutate={canMutate}
    previewNmap={previewNmap}
    importNmap={importNmap}
    onClose={() => setLiveNmapOpen(false)}
  />
) : null}
```

Do **not** disable the button merely because `authorized` is false. The OWASP card uses `disabled={!canMutate || !selectedAssessment}`; the server rejects unauthorized or out-of-scope targets. Disable only for `!canMutate` (Viewer) or no selected assessment. Keep **Import Nmap XML** unchanged.

---

## 2. Repository facts: preserve these invariants

### Current OWASP ZAP implementation is the template

Follow the existing structure rather than inventing a new scanner architecture.

| OWASP ZAP / shared piece | Nmap counterpart or reuse |
|---|---|
| `backend/routes/api.php` | Add a separate `/nmap/*` route group or `nmap-*` routes without changing existing `/scans` contracts. |
| `backend/app/Http/Controllers/Api/V1/ScanController.php` | `NmapScanController`, cloned from `ScanController`, returning `202`, `404`, `409`, `422`, and `500` in the same style. |
| `backend/app/Http/Requests/StartZapScanRequest.php` | `StartNmapScanRequest`; clone Laravel validation conventions. |
| `backend/app/Services/Scanning/ZapScanner.php` | `NmapScanner`. |
| `backend/app/Services/Scanning/ScanStore.php` | `NmapScanStore`, or a carefully generalized shared store; **do not accidentally reuse ZAP-hardcoded filenames**. |
| `backend/app/Services/Scanning/ScanDispatcher.php` | `NmapScanDispatcher`, or generalize dispatch by Artisan command; **do not dispatch `zap:scan` for Nmap**. |
| `backend/app/Console/Commands/RunZapScan.php` | `RunNmapScan`. |
| `backend/app/Http/Resources/ScanResource.php` | `NmapScanResource`. |
| `backend/config/scanner.php` | `scanner.nmap`, reusing shared scan dispatch/storage only where safe. |
| `backend/.env.example` | Document `NMAP_*` variables only for settings actually implemented. |
| `backend/config/filesystems.php` | Reuse `scans`, or add an explicitly configured disk; do not hardcode an unregistered disk. |
| `app/Console/Commands` | Laravel auto-discovers `RunNmapScan`. |
| `ScanScopeValidator` | Reuse if input remains an authorized HTTP(S) URL; extend safely for bare hosts/IPs if Nmap needs them. Never bypass it. |
| `frontend/src/app/components/LiveScanDialog.tsx` | `LiveNmapDialog`; copy dialog/accessibility/polling patterns and replace ZAP output handling. |
| `frontend/src/lib/scannerApi.ts` | Add Nmap request/response types and `startNmapScan`, `getNmapScan`, `fetchNmapReport`, `nmapHealth`. Reuse `apiUrl`, `requestJson`, `unwrap`, `errorMessage`, `sleep`, and `API_BASE`. |
| `previewZap` / `importZap` | **Reuse `previewNmap` / `importNmap`.** |
| `frontend/src/data/parsers.ts::parseNmapReport` | **Reuse.** Backend output must be Nmap XML it already understands. Extend parser only for a deliberate missing field, with tests. |
| `frontend/src/types.ts` | Reuse `Assessment`, `Target`, `Scan`, `Finding`, `ReconEntry`, `ScanTool`, and `ScanStatus`. Reuse `NmapImportPreview` and `ImportResult` from `AppStore`. Add types only for Nmap API/status. |
| `frontend/src/data/repository.ts` | **No new persistence.** |
| `ScanStore` scan disk | Reuse or mirror OWASP atomic JSON status writes; raw scan output remains untouched. |

### Current persistence: no database

- Assessments, targets, scans, raw output, recon, findings, verification, remediation, checklists, activity, snapshots, reports generated on demand, and profile data are in the browser `Workspace`, persisted in `localStorage` key **`gauge.workspace.v1`**.
- `localStorage` is per origin and per browser/profile. It isn’t shared across users or synchronized to a server.
- Backend scan artifacts are files. OWASP currently uses `backend/storage/app/scans/{id}`. Nmap can reuse that scans disk with unique ULIDs or add a separate `nmap-scans` directory; register and configure any new disk.
- There are no Laravel migrations, Eloquent models, API services, or database tables for GAUGE assessments/findings. **Do not add a database for this task.**
- There is no requirement to persist generated reports. Nmap live scan persistence means backend raw scan artifacts + frontend `Scan`, `Recon`, optional `Finding`, `activity`, and `snapshots` in localStorage.

### Existing Nmap import contract: reuse it

`AppStore::previewNmap(text)` returns:

```ts
{
  hosts: number;
  ports: number;
  openPorts: number;
  dns: number;
}
```

`AppStore::importNmap(assessmentId, fileName, text, createFindings)` returns:

```ts
{
  findingsCreated: number;
  skipped: number;       // currently remains 0 for Nmap
  scanId: string;
}
```

`importNmap`:

- calls `parseNmapReport(text)`;
- creates `Scan` with `tool: 'Nmap'`, `status: 'completed'`, `rawOutput: text`, original/derived `sourceFile`, `hostCount`, `openPortCount`, `findingCount`, `alertCount: 0`, and a frontend `S-*` scan id;
- adds `ReconEntry` rows for `kind: 'host'`, `kind: 'port'`, and `kind: 'dns'`;
- de-duplicates recon against existing recon and against rows already added;
- always preserves raw XML;
- if `createFindings` is true, creates **Informational**, **Pending** findings only for ports whose `state === 'open'`; it does not mark anything Confirmed;
- adds activity and score snapshot when findings were created;
- saves through `repository.saveWorkspace`, which serializes the whole workspace to `gauge.workspace.v1`.

### What `parseNmapReport` currently reads

Input must contain `<nmaprun>`. It parses:

- `<host>`;
- an IPv4 `<address>`, falling back to the first address; IPv4 should remain the first tested path;
- `<hostname name="...">`, returning DNS display rows of the form `hostname → address (A)`;
- `<port protocol="..." portid="...">`;
- `<state state="...">`;
- `<service name="..." product="..." version="...">`.

Required output fields are `host`, `port`, `protocol`, `state`, `service`, `product`, `version`, `address`, `hostnames`. Optional `-sV` service/version detection is **not** required for basic host/port discovery; don’t silently enable intrusive or slower scanning. If product/version output is a requirement, add an explicit scan profile and test `-sV`, rather than changing defaults accidentally.

Important current parser limitations: no hosts **and** no ports throws `No hosts or ports found`; corrupt/non-Nmap XML throws; IPv6, `<extraports>`, scripts, OS detection, CPEs, `extrainfo`, and other Nmap XML sections aren’t currently imported. Preserve raw output anyway. A completed empty scan needs explicit frontend handling; don’t send an empty `<nmaprun>` blindly to `previewNmap`. Handle `host_count === 0 && port_count === 0` as “completed—no results,” or deliberately extend `parseNmapReport` to allow empty Nmap XML without weakening its invalid-XML checks.

---

## 3. Safety requirements: match or strengthen OWASP

1. **Explicit human authorization.** Require `confirm_authorized` accepted on every scan. UI must require the checkbox “I am authorized to test this target…”. `confirm_authorized` in a payload is not itself proof; authorization must come from a real user action.
2. **Server-side scope enforcement.** Re-run scope checks in Laravel. Never trust frontend checks, `assessment_id`, `target_id`, or client-provided target scope. The current `ScanScopeValidator` validates only what the caller sends; assessments/targets aren’t in a server database. Be honest about that limitation; don’t claim stronger authority.
3. **Only authorized targets.** No scans of arbitrary discovered hosts, URLs, subnets, ports, domains, or additional targets. Nmap port scanning is scanning *ports on an authorized host*; it must not become host discovery on `192.168.0.0/16`, `--iflist`, local network enumeration, or scanning discovered neighbors.
4. **Target restrictions.** Reuse the current `ScanScopeValidator` checks: HTTP/HTTPS validation if scanning a URL; domain match including subdomains; authorized IP matching; `authorization_reference`; `valid_from`; `valid_until`; exclusions; `target.domain`; `target.authorized_ips`; `target.exclusions`; `target.name`; optional `assessment_id`; optional `target_id`. A target with `domain` or `authorized_ips` requires an authorization reference; a one-off target requires explicit authorization. Preserve private/loopback/reserved-address blocking unless an explicitly named server-side opt-in is implemented; don’t silently reuse a ZAP flag unless shared policy is intentional.
5. **Minimum scope.** Scan only the one validated host. Derive `$host`; don’t pass a URL path, query, credentials, shell fragments, or Nmap arguments from user input. Reject user-controlled `-` / `--` arguments, `@input-file`, `-iL`, `-iR`, `--exclude`, `--script`, `-A`, `-O`, `-sS`, `-sU`, `-sV`, `-Pn`, `-p`, `-p-`, `--top-ports`, `-T5`, `-D`, `-S`, `--source-port`, `-b`, `--proxies`, or arbitrary `extra_args`. Any optional profile/port list must be an allow-listed server-side choice with separate validation, tests, and explicit requirements.
6. **No injection.** Use Symfony `Process` with an **argv array**, not `Process::fromShellCommandline`, `exec`, `shell_exec`, `system`, `passthru`, or a concatenated shell command. Put `--` before the target and keep the target as one separate argument. Keep every optional argument separately allow-listed. On Windows test hostnames, IPv4, IPv6 if supported, spaces, `&`, `|`, `<`, `>`, `^`, `%`, `!`, quotes, semicolons, and leading `-`. Reject invalid targets rather than trying to escape them.
7. **No web-scan confusion.** Nmap host/port discovery isn’t OWASP ZAP active scanning. Don’t add Nmap scripts or intrusive options. Keep ZAP **baseline/full** authorization separate; don’t reuse `confirm_active` or `ZAP_ALLOW_ACTIVE` for Nmap. Nmap live scan isn’t a new verified-vulnerability path; findings remain Pending until human verdict.
8. **Safe executable resolution.** Resolve `NMAP_PATH`, then `nmap` on PATH; validate executable presence; never accept an arbitrary executable path from scan request. On Windows support `nmap.exe` / `nmap`. Bound `nmap --version`. Errors must say Nmap isn’t installed or can’t run, not silently mark success.
9. **Timeouts and cleanup.** Bound total process time (`scanner.nmap.timeout`, env `NMAP_TIMEOUT`, conservative default); kill the process tree if supported; call `$process->stop(0)` in `finally`; close pipes; clean per-scan temp dirs; release locks; always update terminal status. A timeout or partial XML file must **not** produce `report_available: true`. Cap logs; `ScanStore::limitLog` currently uses `scanner.zap.max_log_lines`, so Nmap needs its own bound if shared store isn’t refactored.
10. **Concurrency.** Use non-blocking `flock`. OWASP uses `storage/app/scans/.zap.lock`, one scan at a time. Nmap can use `.nmap.lock`, or share `.scan.lock` to protect Nmap + ZAP together. Return `failed`, not hang, with “Another scan is already running.” Keep dispatch **background**, matching `SCAN_DISPATCH`; **sync** is for tests. Release lock in `finally`.
11. **Secrets.** Don’t put passwords, API keys, authorization documents, cookies, scan request secrets, or environment dumps in output, logs, artifacts, tests, commits, findings, or reports. No Nmap `nmap` authentication flags are needed. `requested_by` in OWASP stores IP; Nmap should avoid storing extra personal data unless required. Keep authorization reference in scope only; don’t echo it in process logs.
12. **Output size.** Bound `nmap.log`, process output, XML size, host/port counts, field lengths, and frontend preview rendering. Reject malformed XML; don’t silently rewrite raw output. Preserve raw output exactly in `Scan.rawOutput`; don’t reserialize scanner XML. Atomic writes for JSON; reliable writes for `report.xml`.
13. **No hidden widening.** Don’t turn on `ZAP_ALLOW_PRIVATE`, `ZAP_ALLOW_ACTIVE`, `SCAN_DISPATCH`, `SCAN_DISK`, `NMAP_*`, or other environment settings. Any new env var requires code + `.env.example` + tests + documentation + explicit justification. Don’t change project dependencies without approval.
14. **Human verification remains unchanged.** Nmap can create Pending findings; it can’t set Confirmed, Rejected, Fixed, verdict notes, remediation, or score by itself. Only existing human verification functions alter verification. AI remains advisory. Score remains `100 − weights of Confirmed findings that are not Fixed`. Nmap open-port findings are Informational anyway.

---

## 4. Recommended backend contract

### Routes (recommended names; keep existing OWASP routes untouched)

```php
Route::prefix('v1/nmap')->group(function (): void {
    Route::get('/health', [NmapScanController::class, 'health']);

    Route::post('/scans', [NmapScanController::class, 'store'])
        ->middleware('throttle:20,1');

    Route::get('/scans/{id}', [NmapScanController::class, 'show'])
        ->where('id', '[0-9A-HJKMNP-TV-Z]{26}')
        ->name('nmap.scans.show');

    Route::get('/scans/{id}/report', [NmapScanController::class, 'report'])
        ->where('id', '[0-9A-HJKMNP-TV-Z]{26}')
        ->name('nmap.scans.report');
});
```

Frontend URLs:

```text
POST /api/v1/nmap/scans
GET  /api/v1/nmap/scans/{id}
GET  /api/v1/nmap/scans/{id}/report
GET  /api/v1/nmap/health
```

Alternatively extend `/api/v1/health` with an `nmap` key. **Do not change `ok`, `zap`, or existing OWASP response fields** in a way that breaks `LiveScanDialog`. If extending shared health, preserve existing `zap` and add `nmap`. If the separate route is chosen, expose `nmapHealth()`.

### `POST /api/v1/nmap/scans`

Minimum repo-compatible request:

```ts
{
  url: string;                 // existing target URL or HTTP(S) URL built from authorized domain
  assessment_id?: string;      // max 64; metadata only; not a DB lookup
  target_id?: string;          // max 64; metadata only
  target?: {
    name?: string;
    domain?: string;
    authorized_ips?: string[];
    exclusions?: string[];
    authorization_reference?: string;
    valid_from?: string;
    valid_until?: string;
  };
  confirm_authorized: true;
}
```

Reuse `LiveScanTarget::targetPayload`. Existing `Target.ports`, `Target.includedEndpoints`, `Target.url`, `Target.authorizedIps`, `Target.validFrom`, `Target.validUntil`, etc. must **not** be silently dropped if port restriction, URL scanning, or scope matching is added. Extend `targetPayload`, `LiveScanTarget`, `StartNmapScanRequest`, `ScanScopeValidator`, Nmap argv construction, tests, and docs together. If Nmap accepts a bare hostname/IP instead of `url`, create a Nmap-specific validator rather than weakening `ScanScopeValidator::validate`; current `ScanScopeValidator` requires HTTP(S) and `url:http,https` in OWASP requires it too.

`StartNmapScanRequest` should use explicit array shapes in PHPDoc, return types, and current Laravel FormRequest conventions. Clone `StartZapScanRequest`, but remove ZAP `profile`, `confirm_active`, and `full`; add no arbitrary Nmap options. Copy `prepareForValidation` boolean coercion for `confirm_authorized` if accepting string booleans, while ultimately requiring `accepted`. Update `messages`, especially OWASP’s ZAP-specific message text.

Response: **202 Accepted**:

```json
{
  "data": {
    "id": "01...ULID",
    "status": "pending",
    "progress": 0,
    "message": "Queued",
    "url": "https://example.com",
    "assessment_id": "A-1",
    "target_id": "T-1",
    "target_name": "Example",
    "report_available": false,
    "host_count": 0,
    "port_count": 0,
    "open_port_count": 0,
    "error": null,
    "log": []
  }
}
```

Do not reuse OWASP `alert_count`, `instance_count`, or `risk_counts`; those aren’t Nmap results. If using shared `ScanStore`, additive fields are safer than removing OWASP fields. Keep `profile` only if frontend needs it; Nmap needn’t invent baseline/full.

### Status

```ts
type NmapScanJobStatus = 'pending' | 'running' | 'completed' | 'failed';

interface NmapScanStatus {
  id: string;
  status: NmapScanJobStatus;
  progress: number;             // integer 0..100; frontend clamps too
  message: string;
  url: string;
  assessment_id?: string | null;
  target_id?: string | null;
  target_name?: string | null;
  report_available: boolean;
  host_count?: number;
  port_count?: number;          // total ports in output, or name it ports_count consistently
  open_port_count?: number;
  service_count?: number;       // optional
  version_count?: number;       // optional
  dns_count?: number;           // optional
  error?: string | null;
  log?: string[];
  created_at?: string;
  updated_at?: string;
  started_at?: string | null;
  finished_at?: string | null;
  report_url?: string | null;
}
```

Use one naming convention; if `scannerApi` expects `port_count`, don’t emit `ports_count`. Pick `port_count`. `NmapScanResource`, mirroring `ScanResource`, can add `report_url` using `route('nmap.scans.report', ...)`. `GET show` returns `{ data: NmapScanStatus }`. Unknown/invalid ULID → **404**. Unknown scan → **404**. Existing scan but no report → **409**. Invalid payload/scope → **422**. Dispatcher startup failure → mark scan failed and return **500** in same shape as OWASP. Sanitize `error`; don’t expose secrets or raw environment. Logs are user-visible and persisted; don’t log credentials.

### `GET .../report`

Return raw Nmap XML:

```php
return response($reportXml, 200, [
    'Content-Type' => 'application/xml',   // or text/xml
    'Content-Disposition' => 'inline; filename="gauge-nmap-'.$id.'.xml"',
]);
```

Return **404** unknown/invalid id; **409** report not ready; only return `report_available: true` after a complete valid `report.xml`. **Do not reuse `ScanStore::report`, which reads `report.json`, or `ScanController::report`, which sets `Content-Type: application/json`.** Frontend `fetchNmapReport` sends `Accept: application/xml,text/xml`, not `Accept: application/json`, and returns response text.

---

## 5. Backend file structure

Create in `backend/app`:

```text
Http/
  Controllers/Api/V1/NmapScanController.php
  Requests/StartNmapScanRequest.php
  Resources/NmapScanResource.php
Services/Scanning/
  NmapScanner.php
  NmapScanStore.php             # or generalize ScanStore
  NmapScanDispatcher.php        # or generalize ScanDispatcher
  NmapScanScopeValidator.php    # only if current scope can't be reused safely
Console/Commands/RunNmapScan.php
```

### `RunNmapScan`

```php
protected $signature = 'nmap:scan {id : The ULID of the queued Nmap scan job}';
protected $description = 'Run an Nmap scan for a queued job';

public function handle(NmapScanner $scanner): int
```

Copy `RunZapScan` validation:

```php
if (! preg_match('/^[0-9A-HJKMNP-TV-Z]{26}$/', $id)) { /* failure */ }
```

Return `self::SUCCESS` when `$scanner->run($id)`, `self::FAILURE` otherwise. Use `--no-interaction` on Artisan calls in development/tests. Don’t create a verification script when feature tests cover it; project instructions prefer tests.

### `NmapScanDispatcher`

Copy `ScanDispatcher`, replace `zap:scan` with `nmap:scan`, replace ZAP error text with Nmap, and launch `php artisan nmap:scan {id}`. Keep `PHP_BINARY`, `base_path('artisan')`, `base_path()`, process quoting (`quote` on Windows, `escapeshellarg` elsewhere), `mergeEnvironment(getenv(), ...)`, shared `SCAN_DISPATCH` unless a separate flag is intentional, `sync`, `background`, `storage/app/tmp`, `TMP`, `TEMP`, `TMPDIR`, Windows `start "" /B ... > NUL 2>&1`, Unix `... &`, `disableOutput`, and `start`. **The dispatcher itself uses a shell only to detach a fixed, safely quoted `php artisan nmap:scan {id}` command. Scanner arguments must remain an argv array inside `NmapScanner`; never concatenate target input into this dispatcher command.** Keep `id` safe by ULID validation generated by `Str::ulid`; never accept it from scan request.

### `NmapScanStore`

Copy `ScanStore`, but don’t inherit ZAP hardcoding accidentally.

Proposed artifact layout:

```text
backend/storage/app/scans/{backend-scan-id}/
  request.json
  status.json
  report.xml
  nmap.log
```

or:

```text
backend/storage/app/nmap-scans/{backend-scan-id}/
  request.json
  status.json
  report.xml
  nmap.log
```

For a separate root, register `nmap-scans` in `backend/config/filesystems.php`; don’t merely call `Storage::disk('nmap-scans')`. Reusing shared `scanner.scans.disk` / `SCAN_DISK` is simpler. Whether shared or separate, `report.xml`, `report.json`, `zap.log`, and `nmap.log` are **different files**. Keep OWASP `report.json` + `zap.log` untouched.

Status defaults must include all OWASP-required fields if sharing `ScanStore`, but Nmap should use Nmap counts. Initialize `report_available=false`; `status=pending`; `progress=0`; `message=Queued`; `error=null`; `log=[]`; `created_at`, `updated_at`, `started_at`, `finished_at`; `assessment_id`, `target_id`, `target_name`; `url`. Store sanitized `request.json`. Use `Str::ulid`, **not** frontend `S-*`. Preserve `requested_at`, `requested_by`, and `target` only if required; don’t collect unnecessary personal/scope data.

Atomic JSON writes should match `ScanStore::writeJson`. `appendLog` must append to **`nmap.log`, not `zap.log`**. `report()` must read **`report.xml`, not `report.json`**. `hasReport()` checks `report.xml`. `delete()` can delete per-scan directory, but no Nmap delete route is required. `limitLog` must read `scanner.nmap.max_log_lines` or shared scanner log limit. Update `@phpstan-type` array shapes. `update()` must validate id, preserve unrelated fields, merge patch, refresh `updated_at`, normalize `log`, write atomically. `readJson`, `isValidId`, `path`, and `disk` retain current ULID and safe relative-path behavior. Never accept `id` containing `..`, `/`, or `\`.

### Shared `ScanStore` refactoring option

A cleaner alternative is generalizing `ScanStore`, not copying it. If refactoring:

- constructor or factory arguments: log filename (`zap.log` vs `nmap.log`), report filename (`report.json` vs `report.xml`), log-limit config key, status counts;
- **preserve every existing OWASP test and runtime filename**;
- ensure OWASP `appendLog` still writes `zap.log`, `report()` still reads `report.json`, `writeReport` still writes `report.json`, Content-Type remains JSON for `/scans/{id}/report`;
- separate Nmap `writeReportXml` / `reportXml`, not accidentally change `report()` return type;
- don’t rename `scanner.zap.max_log_lines` without updating OWASP;
- don’t break Laravel container construction.

Prefer a separate `NmapScanStore` for a small vertical slice. Refactor shared scanning plumbing only after tests prove both scanners.

---

## 6. `NmapScanner::run(string $id): bool`

### Request reading

```php
$request = $this->store->request($id);
if ($request === null) { return false; }
```

Read validated values saved by `NmapScanController`. Don’t re-read arbitrary browser data. Re-run `ScanScopeValidator::validate($url, $target)` at controller time; consider re-running immediately before process start inside worker, especially since scope/time can change. Remember current validation window uses today’s date at request time. Keep `$url`, `$target`, `$assessmentId`, `$targetId`, `$targetName`, `$profile` handling explicit. If no Nmap profile exists, don’t invent one.

### Runtime status sequence

1. Acquire lock. On failure update `failed`, message `Another scan is already running.`, `error`, `finished_at`; return `false`.
2. Resolve `nmap` executable. On failure throw `RuntimeException('Nmap is not installed. Set NMAP_PATH or install Nmap.')`.
3. Update `running`, progress perhaps `3`, message `Preparing Nmap…`, `started_at`, `error=null`.
4. Append safe logs: `Nmap executable: ...`, `Target host: ...`, `Profile: host/port discovery`. OWASP logs executable and target; don’t leak authorization references. Whether executable path itself is sensitive? Keep it if matching OWASP, but don’t include env dumps.
5. Determine `$host`. Current minimum reuses `ScanScopeValidator`, then `parse_url($url, PHP_URL_HOST)`. Normalize hostname case and trailing dot only if scope was checked on same normalized form. Preserve IPv4. If IPv6 is supported, bracket IPv6 for Nmap as required; test it. Never accept `user@host`, `host/path`, `host:port`, `host:other`, `host` beginning `-`, or shell metacharacters. If port restriction is required, derive it only from an allow-listed integer/range, never pass raw user string.
6. Create per-scan temporary directory; output `report.xml`. Construct argv:

```php
$arguments = [
    $nmapPath,
    '-oX', $reportPath,
    '--', $host,
];

$process = new Process($arguments, base_path(), $safeEnvironment);
$process->setTimeout($timeoutSeconds);
$process->start(); // or run(); always cleanup
```

Safe minimum. Do **not** add `-sV`, `-A`, `-O`, `-sS`, `-sU`, `-Pn`, `-n`, `-p`, `-sC`, `--script`, `-iL`, `-iR`, `-D`, `-S`, `-e`, `-g`, `-oG`, `-oN`, `-oS`, `-oA`, `-append-output`, `--stylesheet`, `--webxml`, `--resume`, `--data`, `--data-string`, `--data-file`, `--proxies`, or user `extra_args`. Output to a known per-scan `report.xml`, never to a user path. `-oX -` is allowed only if consuming clean XML from stdout; writing a known temp XML file avoids human output contamination. Keep Nmap output on stdout/stderr bounded. Capture process output into `nmap.log`, not append it indiscriminately. Nmap itself writes `report.xml`. If Nmap emits XML to stdout instead, use `$process->getOutput()`, verify it begins as Nmap XML, and don’t mix in Nmap’s human-readable progress; writing `-oX $reportPath` is simpler.

Process environment: start from `getenv()` only if necessary; merge `TMP`, `TEMP`, `TMPDIR`, `PATH`, and Windows `SystemRoot`, `COMSPEC`, `PATHEXT`, `USERPROFILE`, `APPDATA`, `LOCALAPPDATA`, `ProgramFiles`, `ProgramFiles(x86)`, `ProgramW6432`, `WINDIR`, `HOME`, `LANG`, `LC_ALL`, `SYSTEMDRIVE`, `SYSTEMROOT`, `COMSPEC` without overwriting unrelated user env. Clone or extract `ScanDispatcher::mergeEnvironment` logic; it’s private and can’t be called directly. Do **not** pass scan target secrets in env. `$safeEnvironment` must not be logged. On Windows test Nmap’s `nmap.exe`. No administrator/root privilege is promised or requested. UDP, OS detection, raw sockets, Npcap, admin-only scans, and script scanning aren’t part of minimum scope.

### XML completion

- Wait for process success. **Important Nmap nuance:** some Nmap scans return nonzero when no hosts are up or output was produced with warnings. Only accept nonzero if a complete valid `<nmaprun>...</nmaprun>` report exists **and** requirements say empty/no-host scans are successful. Otherwise treat nonzero as failed. Never mark partial output complete.
- Verify output file exists, is nonempty, size within limit, and contains Nmap `<nmaprun>`. Validate XML with `DOMDocument::loadXML(..., LIBXML_NONET | LIBXML_NOERROR | LIBXML_NOWARNING)`; reject `parsererror`, DTD/external entity risks. Do **not** use `LIBXML_NOENT`, `LIBXML_DTDLOAD`, or network-enabled XML loading. PHP `DOMDocument::loadXML` in current Laravel code is simpler, but external entities must remain disabled; prefer `XMLReader` if hardening. Frontend `DOMParser` receives raw text only after backend validation.
- Empty scan with `<nmaprun>` and no `<host>` is still valid Nmap XML. Keep `report_available=true`, `host_count=0`, `port_count=0`, `open_port_count=0`, `status=completed` if process output was complete. Frontend shows no results; it needn’t call `previewNmap`.
- Copy verified XML to `report.xml`; preserve raw output byte-for-byte. Don’t normalize, reformat, strip comments, or inject fields. `Scan.rawOutput` receives this exact text.
- Counts must match frontend parsing semantics. At minimum `host_count`, `port_count`, `open_port_count`, `dns_count`. `port_count` counts every `<port>`, `open_port_count` counts `state=open`. `service_count` counts nonempty `service name`, `version_count` counts nonempty `version`; `dns_count` counts emitted hostnames. If sharing counts with frontend, test equality on fixtures. Don’t derive counts from English log output.
- Update `progress=100`, `message='Scan complete'`, `report_available=true`, `status=completed`, `finished_at`, `error=null`, and `host_count`, `open_port_count`, etc. Existing `importNmap` uses `hostCount` / `openPortCount` in localStorage; backend `report.xml`, not backend status counts, drives actual import. A clean scan need not import anything.
- On `Throwable`, append sanitized `ERROR: ...`, update `failed`, `message='Scan failed'`, `error`, `finished_at`; `report_available` remains false. Return `false`; don’t rethrow after marking status, matching `ZapScanner`. Delete incomplete output. In `finally`, stop/kill process, close pipes, remove temporary per-scan files, release lock. Don’t delete persisted per-scan `report.xml`, `request.json`, `status.json`, `nmap.log`; only temp runtime. Cleanup failures must not turn a completed scan into a falsely successful one; log safe cleanup warnings.

---

## 7. Scope validator changes

Reuse `backend/app/Services/Scanning/ScanScopeValidator.php` if minimum Nmap scans an already scope-checked HTTP(S) `url`. In controller, call:

```php
$this->scope->validate($url, $target);
```

Do **not** call a different `check()`, `validateUrl()`, or browser-only check. Do not pass arbitrary Nmap targets. Never strip `exclusions`, `authorization_reference`, `valid_from`, `valid_until`, `domain`, `authorized_ips`, or `name` just because Nmap only needs `$host`. Preserve `$target` shape sent by `targetPayload`.

Current matching details to preserve:

- `domain` is normalized; `http://` / `https://` domain prefix is parsed to host; trailing dot and case are normalized; match is exact host or subdomain under `domain`.
- `authorized_ips` match `$host` or DNS-resolved A/AAAA addresses.
- `authorization_reference` required when `domain` or `authorized_ips` is non-empty.
- `valid_from` / `valid_until` inclusive; invalid dates aren’t allowed by FormRequest when supplied; currently invalid strings passed directly inside `$target` are ignored by `toDate`, so strictness can’t be assumed beyond FormRequest.
- `exclusions` supports full URLs, `/path`, `host/path`, `host`, `domain/path`, etc.; current checks aren’t perfect host-only semantics. For Nmap host-only scans, don’t pretend exclusions like `/admin` prevent scanning `host:22`; explicitly test intended semantics. If Nmap is authorized to scan host ports, web-path exclusions don’t automatically exclude ports. State this accurately rather than claiming full exclusion coverage.
- `validateTargetIsPublic` blocks `localhost`, `.localhost`, `.local`, private/reserved/loopback IPs, and DNS-resolved private/reserved addresses unless `scanner.zap.allow_private_targets`. If Nmap gets `scanner.nmap.allow_private_targets`, modify `ScanScopeValidator` to choose the right policy key for Nmap. **Do not accidentally allow private targets for both scanners.** Simplest minimum: reuse `ZAP_ALLOW_PRIVATE` policy if product intends shared private-target policy; document it honestly. No private testing in unit tests without mocking `resolve`.
- `$scheme` must be `http` or `https`; `$host` required. `ftp`, `file`, `gopher`, `ldap`, `ssh`, `telnet`, `smb`, bare IPv4, bare domain, and `host:port` aren’t accepted by current OWASP request/validator. Don’t silently broaden Nmap unless tests and scope checks are added.
- `validateScope` early-returns matching checks when no `domain`/IPs but **still** runs exclusions, authorization-window, and public-target checks. FormRequest separately requires `confirm_authorized`. Explicit user confirmation doesn’t replace scope checks.
- `requested_by`, `assessment_id`, `target_id`, and `target_name` are metadata; currently `ScanScopeValidator` can’t verify they belong to a localStorage assessment/target. Don’t invent DB checks. If server authority is required, first implement shared server-side assessment/target persistence; that’s outside this Nmap task.

---

## 8. Frontend `scannerApi` additions

Keep `API_BASE` / Vite `/api` proxy. `VITE_API_BASE_URL`, `VITE_API_PROXY_TARGET`, `FRONTEND_URL`, `/api/v1`, and JSON error shape (`message`, `errors`) remain unchanged. `requestJson`, `unwrap`, `errorMessage`, `sleep`.

Suggested types:

```ts
export type NmapScanJobStatus = 'pending' | 'running' | 'completed' | 'failed';

export interface StartNmapScanPayload {
  url: string;
  assessment_id?: string;
  target_id?: string;
  target?: LiveScanTarget;       // reuse existing LiveScanTarget
  confirm_authorized: boolean;
}

export interface NmapScanStatus {
  id: string;
  status: NmapScanJobStatus;
  progress: number;
  message: string;
  url: string;
  assessment_id?: string | null;
  target_id?: string | null;
  target_name?: string | null;
  report_available: boolean;
  host_count?: number;
  port_count?: number;
  open_port_count?: number;
  service_count?: number;
  version_count?: number;
  dns_count?: number;
  error?: string | null;
  log?: string[];
  created_at?: string;
  updated_at?: string;
  started_at?: string | null;
  finished_at?: string | null;
  report_url?: string | null;
}
```

`NmapImportPreview`, if not already imported from `AppStore`, mirrors `{ hosts; ports; openPorts; dns }`. `ImportResult`, if not already shared, mirrors `{ findingsCreated; skipped; scanId }`.

Functions:

```ts
export async function startNmapScan(payload: StartNmapScanPayload): Promise<NmapScanStatus>
export async function getNmapScan(id: string): Promise<NmapScanStatus>
export async function fetchNmapReport(id: string): Promise<string>
export async function nmapHealth(): Promise<NmapScannerHealth>
```

- `startNmapScan`: `POST apiUrl('/api/v1/nmap/scans')`, JSON Content-Type, `body: JSON.stringify(payload)`, `Accept: application/json`; return `unwrap(data)`.
- `getNmapScan`: `GET apiUrl('/api/v1/nmap/scans/' + encodeURIComponent(id))`; return `unwrap(data)`.
- `fetchNmapReport`: `GET .../report`, `Accept: application/xml,text/xml`, **return text**; on error, read response text, attempt JSON error extraction only for error responses, throw `errorMessage(...)`, never `JSON.parse` the successful XML.
- `nmapHealth`: `GET /api/v1/nmap/health` (or extend `scannerHealth`); don’t expose secrets.
- Reuse `sleep(1000)`. Use `AbortController` if cancellation should stop HTTP requests; regardless of dialog cancellation, backend scan cancellation requires a separate server cancel endpoint, which isn’t currently required. **Don’t claim cancelling dialog kills Nmap.** `cancelled.current` only stops frontend importing; an already-started server scan may continue. OWASP dialog currently doesn’t call a backend cancel. Keep wording accurate.

---

## 9. `LiveNmapDialog`: clone OWASP, replace output semantics

### Required structure

Copy `LiveScanDialog` conventions:

```tsx
<div className="dialog-scrim" onClick={onClose}>
  <div
    ref={dialogRef}
    className="dialog dialog-wide"
    role="dialog"
    aria-modal="true"
    aria-labelledby="live-nmap-title"
    onClick={(e) => e.stopPropagation()}
  >
```

- Title: `Run Nmap scan`.
- Message: server-side Nmap scan for `assessment.name`; only scan authorized systems.
- `Phase = 'setup' | 'running' | 'done'`.
- `assessmentTargets`, `targetInScope`, `scopedTargets`, `initialTarget`, `selectedTargetId`, `selectedTarget`; same `targetToUrl`, `targetPayload`, `isValidHttpUrl`, `today`, `todayISO`, `inDateWindow`.
- `targetToUrl` currently prefers `target.url`, then `https://domain`. Reuse if Nmap needs URL. If Nmap accepts bare `domain`, replace only this helper with `targetToHost`; don’t pass `https://` blindly. Keep `domain`, `url`, `name`, `authorizedIps`, `exclusions`, `authorizationReference`, `validFrom`, `validUntil`.
- `url` state, not `host`, if reusing `ScanScopeValidator`. Require complete HTTP(S) URL. Prefill authorized target in scope. `chooseTarget` resets URL.
- `confirmAuthorized`; required checkbox.
- `scan`, `preview`, `reportText`, `createFindings`, `error`, `health`, `cancelled`, `onCloseRef`, `dialogRef`.
- `Escape` closes; scrim closes; inner click stops propagation; focus first field; restore keyboard accessibility; `aria` progress and error roles; hidden `sr-only` labels if copied. Use `className="field-error" role="alert"`. Keep `ScanLine`.
- Health check calls `nmapHealth`, sets `health`, catches to `null`. Display Nmap not installed if returned `installed: false`, including `NMAP_PATH`. Don’t check `health.zap`.
- Selected target not in scope warning; scope enforcement still happens server-side. Current `authorized` global in `Scanners` isn’t a reliable per-target check; use dialog `targetInScope`.
- `clampProgress`; render `progress`, `scan.message`, `scan.error`, last 14 `scan.log`.
- `errorText`. No fake progress; backend progress updates only.

### `runScan`

```ts
setError(null);
setPreview(null);
setReportText(null);
setScan(null);

// validate trimmed URL, HTTP(S), confirmAuthorized
setPhase('running');

let created: NmapScanStatus;
try {
  created = await startNmapScan({
    url: trimmedUrl,
    assessment_id: assessment.id,
    target_id: selectedTarget?.id,
    target: targetPayload(selectedTarget),   // reuse
    confirm_authorized: true,
  });
} catch (e) { setPhase('setup'); setError(errorText(e)); return; }

if (cancelled.current) return;
setScan(created);

let current = created;
try {
  while (current.status === 'pending' || current.status === 'running') {
    await sleep(1000);
    if (cancelled.current) return;
    current = await getNmapScan(created.id);
    if (cancelled.current) return;
    setScan(current);
  }
} catch (e) { setPhase('done'); setError(errorText(e)); return; }

setPhase('done');

if (current.status === 'failed') { setError(...); return; }
if (current.status !== 'completed' || !current.report_available) return;

// Clean completed scan with zero Nmap results: show no results; don't call previewNmap.
if ((current.host_count ?? -1) === 0 && (current.port_count ?? -1) === 0) return;

try {
  const text = await fetchNmapReport(created.id);
  if (cancelled.current) return;
  setReportText(text);
  const reportPreview = previewNmap(text);   // REUSE
  if (cancelled.current) return;
  setPreview(reportPreview);
} catch (e) { if (!cancelled.current) setError(errorText(e)); }
```

Use `host_count`/`port_count`, **not OWASP `alert_count`.** A scan can have hosts but no open ports; still call `previewNmap`, since `parseNmapReport` accepts hosts with no ports. A scan can have `port_count > 0`; call preview. `open_port_count === 0` does **not** mean no Nmap output. A scan can have DNS/hostnames but `host_count` semantics need test. If status counts are omitted, attempt preview when `report_available`; handle empty scan separately. Never early-return based on `alert_count`.

**Do not early-return `(current.alert_count ?? -1) === 0`.** That’s OWASP-only. Copy `LiveScanDialog`, replace alert logic with Nmap logic. `completedNoResults`, `completedWithResults`, `hasReport`, and `hasResults` must check Nmap counts / `report_available`, not alerts. If `host_count`/`port_count` aren’t emitted, use `report_available` + preview outcome.

### `confirmImport`

```ts
if (!reportText) return;
try {
  importNmap(
    assessment.id,
    `live-nmap-${scan?.id ?? 'scan'}.xml`,
    reportText,
    createFindings,       // match existing checkbox; default false like ImportModal
  );
  onClose();
} catch (e) { setError(errorText(e, 'Import failed.')); }
```

- File name ends `.xml`, not `.json`.
- `importNmap` expects raw Nmap XML. Backend `report.xml`.
- `createFindings` default **false**; when true, create Pending Informational findings from open ports. `preview.openPorts` can show count. Recon is imported regardless.
- Don’t call `importZap`, `fetchScanReport`, `startScan`, `getScan`, `previewZap`, `ScanProfile`, `confirm_active`, `profile`, ZAP alert/risk rendering, `@programName`, or `site[].alerts[]`.
- On import, existing `appendSnapshot`, `withActivity`, `repository.saveWorkspace`, scan history `S-*`, raw output, recon, findings, verification state preservation remain. No parallel storage. On reimport, rely on current `importNmap` de-duplication behavior; test it. Its `skipped` return isn’t a measure of recon duplicates, and `findingCount` on new `Scan` reflects `createdFindings`, not every open port. Don’t promise stronger dedup than code provides.
- Render `preview.hosts`, `preview.ports`, `preview.openPorts`, `preview.dns`; if `createFindings`, say **`preview.openPorts` possible new Informational findings**, but actual `findingsCreated` is known only after `importNmap`. Better offer **Import results**, call `importNmap`, and show result via existing toast; don’t claim `preview.newCount`, which Nmap doesn’t provide. `NmapImportPreview` has no `newCount` / `duplicateCount`.
- `Import` button disabled `!canMutate`. Viewer can’t mutate. **Run scan** disabled `!canMutate || !confirmAuthorized` inside dialog, matching OWASP; outer button disabled `!canMutate || !selectedAssessment`.
- **Running** button disabled `Scanning…`. **Done** `Run another scan`. If preview exists `Import…`. `cancelled.current` guards async imports. Cancel/close wording doesn’t claim server cancellation.

### Scanner `Scan` rendering

No change needed to scan history, raw output, or recon rendering if backend emits supported XML. `Scan.tool='Nmap'`, `Scan.status='completed'`. Findings/recon pages read local state. Reports read findings; recon isn’t inserted into generated reports unless existing report sections are extended. Do not claim Nmap recon automatically appears in PDF unless verified.

---

## 10. Configuration, discovery, environment, docs

### Backend config proposal

```php
'nmap' => [
    'path' => env('NMAP_PATH'),
    'timeout' => (int) env('NMAP_TIMEOUT', 300),
    'max_log_lines' => (int) env('NMAP_MAX_LOG_LINES', 300),
    // 'allow_private_targets' => (bool) env('NMAP_ALLOW_PRIVATE', false),
    // 'scan_type' => env('NMAP_SCAN_TYPE', 'quick'),
],
```

Only add commented/implemented keys that code reads. Reuse `scanner.dispatch`, `scanner.scans.disk`. `SCAN_DISPATCH=background|sync`, `SCAN_DISK`, shared `storage/app/scans`; reuse `ZAP_ALLOW_PRIVATE` only if intentionally shared; **`ZAP_ALLOW_ACTIVE` doesn’t apply**. Don’t require Java or OWASP ZAP for Nmap. Nmap executable is external; don’t add Composer packages.

`.env.example`, copy safe blanks/defaults:

```ini
NMAP_PATH=
NMAP_TIMEOUT=300
```

Add `NMAP_ALLOW_PRIVATE=false` **only if** `ScanScopeValidator` is changed; name it `NMAP_ALLOW_PRIVATE`, don’t imply it currently works. No real keys. `.gitignore` generated Nmap scan artifacts if stored under repo; current `storage/app/scans/*`, `storage/app/tmp`, etc. may already cover shared scans. Check before changing. `storage/app/nmap-scans` needs ignore if created.

### Installation / health

Document external prerequisite: Nmap installed and `nmap` on PATH, or `NMAP_PATH` pointing to executable. Windows Nmap usually requires Npcap for some scan types; minimal port scans may also require privileges depending OS. Don’t promise SYN scan; use Nmap’s default unprivileged scan or `nmap -oX ...` requirements actually tested. Check version with `nmap --version`, and verify `nmap.health`. Don’t run an external test target automatically. Only test authorized targets.

`NmapScanner::health()` returns `installed`, `path`, `version`, `dispatch`, `timeout`, optional `private_targets_allowed`, `scan_type`. Bound output and don’t reveal secrets. `ScanController::health` currently `ok` means ZAP installed; preserve it and add `nmap`, or expose separate Nmap health. If changing `ok`, require checking all callers and tests; safer additive. `LiveScanDialog` checks `health.zap`, so a separate `LiveNmapDialog` checks `health.nmap` / Nmap health.

### Frontend env

No Nmap key is needed in `frontend/.env.example`. Existing `VITE_API_BASE_URL`, `VITE_API_PROXY_TARGET`, `FRONTEND_URL`, `http://localhost:5173`, backend `http://127.0.0.1:8000`, `/api`, `/api/v1`, and `php artisan serve` remain. Vite proxy `/api` forwards. Run backend + frontend. `localStorage` inspection key `gauge.workspace.v1`; don’t inspect browser LevelDB `.ldb`.

### Docs

Update root `README.md` under backend live scanning / testing tools: Nmap prerequisite, `NMAP_PATH`, `NMAP_TIMEOUT`, scan profile, output `report.xml`, live Nmap workflow, no DB, raw + parsed persistence, scope/safety, cancel limitations, empty scans, verification unchanged. Keep OWASP docs intact. Say manual Nmap import still works when backend Nmap isn’t installed. Correct stale `appshellcontext.txt`, `frontend/src/data/parsers.ts` header “no backend yet”, `Scanners.tsx` comment “button needs a backend”, and `ScanStore` comments only if touching those areas; don’t make unrelated doc churn. `docs/` is listed in root `.gitignore`, so put this guide at repo root or another tracked location. **This file itself must be committed**, not left in ignored `docs`.

---

## 11. Tests: implement with features, not a separate verification script

Follow `backend/AGENTS.md`, `testing-best-practices`, Laravel Pint, PHPUnit attributes, `php artisan make:test --phpunit`, factory guidance (no models needed), and frontend Vitest + Testing Library style. Don’t create database tests for this no-database feature. Mock process/executable/scope/dispatcher; don’t require Nmap in ordinary unit tests. Add a separately marked, explicitly authorized integration test only if project policy permits; never scan a public target in automated tests. Use `192.0.2.*` / `example.com` in *unit payloads* only when process/scope is mocked; tests must not actually scan reserved/documentation addresses.

### Backend tests

Clone relevant `StartZapScanTest`, `ScanDispatcherTest`, `RunZapScanTest` if present, `ZapScanStoreTest`, `LiveScanDialog` patterns, and `ScanScopeValidatorTest`.

**Request + controller**

- valid authorized payload → **202**, `data.id`, `status=pending`, `progress=0`, `report_available=false`, `assessment_id`, `target_id`, `target_name`, `url`, `message=Queued`.
- `id` matches `/^[0-9A-HJKMNP-TV-Z]{26}$/`.
- `request.json` created; `target`, `confirm_authorized`, `assessment_id`, `target_id`, `target_name`, `requested_at`, `requested_by` policy correct; `status.json`.
- `confirm_authorized` required/accepted; `false`, missing, invalid, `null` rejected; string boolean coercion tested if implemented.
- `url` required, string, max length, valid HTTP(S); reject `ftp`, `file`, `ssh`, malformed, no host, credentials, userinfo, missing scheme, invalid port, `localhost`, private/reserved IPs, DNS-resolved private targets, `.local`, `.localhost`, excluded targets, unauthorized domain/IP, out-of-scope subdomain, expired `valid_until`, future `valid_from`, missing `authorization_reference`, invalid/overlong `domain`, `authorization_reference`, `assessment_id`, `target_id`, `name`, `authorized_ips`, `exclusions`, `valid_from`, `valid_until`.
- `ScanScopeValidator::validate` called **once** with exact `$url`, `$target`; called with `[]` when target omitted; not called when FormRequest validation fails. `dispatch` called **once** with generated `$id`; **not** called on scope rejection; `assessment_id` / `target_id` don’t trigger DB queries.
- `target` omitted/null/array; `target.*` values not silently discarded; `target.authorized_ips.*`, `target.exclusions.*` item shape enforced; `target.domain`, `target.authorization_reference`, `target.valid_from`, `target.valid_until`, `target.name` pass through.
- no Nmap `profile`, `full`, `baseline`, `confirm_active`, or arbitrary args accepted / forwarded.
- dispatcher throws → scan status `failed`, `message='Could not start the scan worker.'` (match OWASP) or accurate Nmap message, `error`, `finished_at`; **500**; `dispatch` failure doesn’t return **202**. Keep response shape.
- dispatch `sync` calls `Artisan::call('nmap:scan', ['id'=>$id])`; `background` uses `nmap:scan`, fixed `$id`, `PHP_BINARY`, `artisan`, safe quoting; no target/user args in dispatch command; `storage/app/tmp`; environment; Windows + Unix; unknown id no-op safe.

**Report + status**

- `GET` invalid id / unknown id → **404**; known id status returns `{data}`; fields preserved; `report_url` points `nmap.scans.report`.
- known id, no `report.xml` → **409**; `report_available=false`; empty `report.xml` when produced complete is distinguished from missing; `report_available=true` + empty Nmap `<nmaprun>` works.
- completed report returns exact raw XML bytes; Content-Type `application/xml` or `text/xml`; Content-Disposition `.xml`; `report_available=true`.
- `GET report` on failed / running / incomplete scan → **409**; doesn’t accidentally read `report.json`; no report from another scan id.

**Store**

- `create`, `request`, `status`, `update`, `appendLog`, `report`, `hasReport`, `delete`, disk.
- atomic JSON writing, ULID validation, log cap `scanner.nmap.max_log_lines` or shared key, safe paths, `nmap.log` append, `report.xml`, status patch merge, timestamps.
- raw XML isn’t passed through `json_encode` / reserialized / stripped.
- no Nmap scan uses `report.json`, `zap.log`, `report()` reading `report.json`, `ScanController::report`, `ScanResource`, `ScanDispatcher`, `RunZapScan`, or `zap:scan`.

**Scanner run**

- successful minimal Nmap XML fixture matching `parseNmapReport`, including host, address, hostnames, open + filtered + closed ports, service, product, version; `nmaprun`; no hosts; no ports; hosts + no ports; no open ports; malformed XML; non-Nmap XML; output partial on process failure.
- `nmap` resolution success/failure; `NMAP_PATH`; PATH; `nmap.exe`; version; no shell; process `argv` exactly `[nmap, '-oX', reportPath, '--', host]` for minimum profile; `$host` one argument; `--`; no target concatenation; no injected args. Targets `example.com;whoami`, `example.com && whoami`, `example.com|whoami`, `example.com\nevil`, `example.com\revil`, `-iL`, `-sV`, `--script`, `--`, `@file`, `example.com/path`, `user@example.com`, `example.com:22`, `example.com:80`, `http://example.com`, `https://example.com`, shell metacharacters, Unicode edge cases, leading `-`, leading whitespace, trailing dot.
- URL scope derivation rejects credentials, query, fragment, non-HTTP(S), excluded, unauthorized; doesn’t scan URL path; no subnet; no extra targets; no Nmap-discovered targets.
- scan runtime `report.xml`; XML validation; XML size; output capture; `nmap.log`; `progress` sequence; `status=running/completed/failed`; `started_at`, `finished_at`, `updated_at`; `error`; `message`.
- counts `host_count`, `port_count`, `open_port_count`, `service_count`, `version_count`, `dns_count`, matching `previewNmap` / `parseNmapReport`.
- timeout; process nonzero; Nmap no-results exit behavior; kill process; `$process->stop(0)`; pipes; temp cleanup; report not available on failure; status update on `Throwable`; lock acquired/released; lock contention; cleanup in `finally`; one scan at time.
- no process actually runs in unit tests; no network; no admin; no secrets in logs; no environment dumps.

### Frontend tests

**Scanners**

- Nmap `Run scan` exists and is **not disabled** when `canMutate=true` + `selectedAssessment`.
- replaced `Live scanning: not connected (needs backend)` / `Server-side scanning is not connected yet.`.
- `Run scan` disabled when Viewer `canMutate=false`, no `selectedAssessment`, `confirmAuthorized=false` in dialog; outer button requires only `canMutate` + `selectedAssessment`.
- click `Run scan` opens `LiveNmapDialog`; existing `Import Nmap XML` still opens `ImportModal`, `createFindings`, preview, sample/fixture behavior unaffected; OWASP `liveScanOpen` / `LiveScanDialog` unaffected.

**`LiveNmapDialog`** clone OWASP test, mock `scannerApi` `startNmapScan`, `getNmapScan`, `fetchNmapReport`, `nmapHealth`, `sleep`, not `startScan`. Use valid `Assessment`, `Target`.

- health shape `nmap.installed`.
- target prefill `target.url`, `domain`, `name`, `authorizedIps`, `exclusions`, `authorization_reference`, `valid_from`, `valid_until`.
- `targetPayload` exact keys currently sent: `name`, `domain`, `authorized_ips`, `exclusions`, `authorization_reference`, `valid_from`, `valid_until`. Don’t invent `ports`, `includedEndpoints`, `url`, `target_id`, `assessment_id`, `target` inside `target`; separate top-level `target_id`.
- `assessment_id=A-1`, `target_id=T-1`, `target`, `confirm_authorized=true`, `url`. No `profile`, `confirm_active`.
- pending → running → completed; `report_available`; progress clamped; log rendering; `sleep(1000)`; status polling; `getNmapScan(created.id)`.
- `fetchNmapReport(created.id)`, raw XML, `previewNmap`, `importNmap(assessmentId, 'live-nmap-<id>.xml', xml, createFindings)`.
- `createFindings=false` default; `createFindings=true`; open-port `findingCount`, no claim Confirmed.
- no call `importZap`, `previewZap`, `fetchScanReport`.
- `alert_count`, `instance_count`, `risk_counts`, ZAP risk rendering absent; no OWASP `Import N finding` wording that assumes vulnerabilities.
- completed + no hosts + no ports + `report_available=true` → **no results**, no preview error.
- completed + hosts + no ports + `report_available=true` → preview + import recon.
- completed + `open_port_count=0` + `port_count>0` → preview + import recon.
- completed + no `alert_count` → works.
- completed + `report_available=false`, `failed`, error, rejected start, rejected poll, rejected report, rejected preview/import, cancelled; phase returns setup/done appropriately; `Run another scan`.
- raw output preservation; recon + findings + scan saved in same `Workspace`; `Scan.tool='Nmap'`; `Scan.rawOutput`; `Scan.sourceFile`.
- `Escape`, scrim, `onClose`, `aria`, focus, keyboard, responsive `.dialog`, `.dialog-wide`, `.scan-log`, `.import-preview`, `.progress-*`.

**Scanner API**

- URL `/api/v1/nmap/scans`, `/api/v1/nmap/scans/id`, `/api/v1/nmap/scans/id/report`, `/api/v1/nmap/health`.
- `VITE_API_BASE_URL`, `apiUrl`, trailing slash removal.
- JSON Content-Type, `encodeURIComponent`, `Accept`, `body`.
- `unwrap(data.data ?? data)`.
- successful XML returned verbatim; successful XML isn’t `JSON.parse`.
- `message`, `errors`, fallback error handling; **409**, **422**, **500**, network error.

**Existing parser + store**

- backend XML fixture → `previewNmap` counts + `importNmap`.
- `parseNmapReport`, `ReconEntry`, `Finding`, `Scan`, `Workspace`, `repository.saveWorkspace`, `localStorage`, `appendSnapshot`, `withActivity`, `sourceFile`, raw output.
- verification status stays Pending; no AI auto-confirm; remediation unchanged; reports unaffected.
- reimport / de-duplication currently tested accurately; don’t promise `skipped` counts Nmap recon duplicates.

---

## 12. End-to-end verification

```powershell
git status --short                    # preserve pre-existing user changes; no accidental overwrites
nmap -oX <temp-file> -- <authorized-host>   # ONLY against explicitly authorized test infrastructure
```

Don’t put a real target in committed test data.

Backend:

```powershell
cd backend
php artisan list nmap
php artisan nmap:scan --help         # syntax check after implementation
php artisan test --compact
php artisan test --compact tests/Feature/NmapScanTest.php   # adjust actual test name
vendor/bin/pint --dirty --format agent
```

Frontend:

```powershell
cd frontend
npm test
npm run build
```

Focused tests first, full suites after. Laravel Boost says run `vendor/bin/pint --dirty --format agent` if PHP changed, `php artisan test --compact`, frontend `npm test`, `npm run build`. Follow `testing-best-practices`, `laravel-best-practices`, `php`, `pint`, `phpunit`, and `testing-best-practices` skills if available.

Manual checklist:

1. Start `backend` `php artisan serve`; start `frontend` `npm run dev`.
2. Confirm Nmap health reports installed; no ZAP/Java requirement for Nmap.
3. Create assessment + authorized target. Check `authorizationReference`, `validFrom`, `validUntil`, `domain`, `authorizedIps`, `exclusions`, `name`, `url`, `assessmentId`.
4. Select assessment; open Scanners → Nmap; **Run scan** opens.
5. Confirm authorized checkbox; run only explicitly authorized scope.
6. Poll progress/log; completed no results, completed results, failed Nmap, unauthorized scope, excluded target, expired authorization, private target, Nmap missing, timeout, concurrent scan.
7. Inspect backend `storage/app/scans/{id}` or `storage/app/nmap-scans/{id}`; verify `request.json`, `status.json`, `report.xml`, `nmap.log`.
8. Confirm raw XML + parsed recon + `Scan` + `Scan.rawOutput`; optional Pending Informational open-port findings; no Confirmed; no DB.
9. Inspect `localStorage.gauge.workspace.v1`, filter `assessments`, `scans`, `recon`, `findings`, `activity`, `snapshots`.
10. Human verify Pending findings unchanged; Fixed requires existing Assessor/Admin + retest note; Rejected requires note.
11. Generated Print-to-PDF / Download JSON / **Settings → Data** export remain external outputs, not automatically saved generated reports.
12. Clear browser localStorage or use another origin/profile to verify there’s no hidden server database.
13. Run existing OWASP ZAP tests + manual smoke to prove no `report.json`, `zap.log`, `zap:scan`, Content-Type, scope, dispatch, or health regressions.

---

## 13. Agent execution checklist

- [ ] Read `backend/AGENTS.md`; check `.ai/rules`; `git status`; don’t overwrite user changes; don’t create unrelated docs/files; don’t change dependencies.
- [ ] Keep **no database**; don’t add migrations/models or change localStorage repository.
- [ ] Keep OWASP ZAP `/scans`, `zap:scan`, `report.json`, `zap.log`, `Content-Type: application/json`, `LiveScanDialog`, `scanApi`, `importZap`, `ScanScopeValidator`, `ScanStore`, `ScanDispatcher`, health fields intact.
- [ ] Replace exactly Nmap `Run scan` disabled/no-op block; keep button text `Run scan`; enable on `canMutate` + `selectedAssessment`; open `LiveNmapDialog`.
- [ ] Replace **Live scanning: not connected (needs backend)**; replace title `Server-side scanning is not connected yet.`.
- [ ] Reuse `targetPayload`, `LiveScanTarget`, `targetToUrl`, `inDateWindow`, `todayISO`, `clampProgress`, `errorText`, `Phase`.
- [ ] Reuse `previewNmap`, `importNmap`, `parseNmapReport`, `Scan`, `ReconEntry`, `Finding`, `Workspace`, `repository`.
- [ ] Nmap output is **Nmap XML `nmap -oX`, extension `.xml`, `report.xml`, Content-Type XML, `fetchNmapReport`, `live-nmap-*.xml`.**
- [ ] Backend runs Nmap server-side; browser never runs Nmap.
- [ ] Backend file artifacts + frontend localStorage paths are separate; backend ULID `{id}` isn’t frontend `S-*`.
- [ ] Status `pending/running/completed/failed`, `progress`, `message`, `report_available`, Nmap counts, `error`, `log`, timestamps.
- [ ] Conditional routes `POST/GET`, report, health, `202`, `404`, `409`, `422`, `500`, `throttle:20,1`.
- [ ] Scope checks before dispatch + before scan if safe; explicit `confirm_authorized`; no scope weakening; no arbitrary Nmap args; no injection; private targets remain blocked unless explicitly enabled; no active/intrusive scanning.
- [ ] `nmap -oX output.xml -- host`, one host, no shell, timeout, kill, cleanup, lock, process safety.
- [ ] `NmapScanStore` doesn’t reuse `ScanStore::appendLog` (`zap.log`), `ScanStore::report` (`report.json`), `ScanStore::writeReport` (`report.json`), `ScanController::report`, `ScanDispatcher`, `RunZapScan`, `ScanResource`, `zap:scan`.
- [ ] `NmapScanDispatcher` uses `nmap:scan`, not `zap:scan`.
- [ ] `RunNmapScan` validates ULID, `NmapScanner`, `nmap:scan`.
- [ ] Config `scanner.nmap`, `NMAP_PATH`, `NMAP_TIMEOUT`, `.env.example`, health; shared `SCAN_DISPATCH`, `SCAN_DISK`.
- [ ] Conditional `.gitignore`, README, stale docs; this `guide.md`.
- [ ] Tests backend request/controller/store/dispatcher/command/scanner/report/scope + frontend scanners/dialog/api/parser/store; existing OWASP + Nmap manual import tests.
- [ ] Full `php artisan test --compact`, `vendor/bin/pint --dirty --format agent`, `npm test`, `npm run build`.

---

## 14. Definition of done

A dev should be able to pull the repo, find this `guide.md`, follow it without inventing incompatible choices, and deliver Nmap live scanning that:

1. Makes Nmap’s **Run scan** button clickable exactly like OWASP’s.
2. Uses server-side Nmap, safe argv, strict authorized scope, explicit human confirmation, timeouts, locking, logs, error states.
3. Produces raw Nmap XML `report.xml`; sends it through existing `previewNmap` + `importNmap`.
4. Creates raw `Scan`, parsed recon, optional Pending findings in **`gauge.workspace.v1`**, not a database.
5. Preserves verification, remediation, score, reports, raw output, activity, snapshots.
6. Leaves all existing OWASP ZAP behavior and manual Nmap XML import working.
7. Adds tests, configuration, installation/health docs, env examples, artifact ignore rules, and cleanup instructions.
8. Doesn’t claim database persistence, server-side assessment/finding storage, generated-report storage, cancellation, extra Nmap features, or stronger scope guarantees than implemented.
