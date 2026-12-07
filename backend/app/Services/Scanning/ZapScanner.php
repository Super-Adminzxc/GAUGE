<?php

namespace App\Services\Scanning;

use Illuminate\Support\Facades\File;
use Illuminate\Support\Facades\Http;
use RuntimeException;
use Symfony\Component\Process\Process;
use Throwable;

/**
 * Runs OWASP ZAP in daemon mode for a single scan.
 *
 * Each scan gets its own ZAP home and port, so a ZAP window or daemon the user
 * already has open is never touched. Baseline scans use the spider plus ZAP's
 * passive scanner. Full scans opt into the active scanner.
 */
class ZapScanner
{
    public function __construct(private readonly ScanStore $store) {}

    /**
     * Execute a queued scan. The result is written to the scan status file.
     */
    public function run(string $id): bool
    {
        $request = $this->store->request($id);

        if ($request === null) {
            return false;
        }

        $lock = $this->acquireLock();

        if ($lock === null) {
            $this->store->update($id, [
                'status' => 'failed',
                'message' => 'Another scan is already running.',
                'error' => 'Another scan is already running. Wait for it to finish and try again.',
                'finished_at' => now()->toIso8601String(),
            ]);

            return false;
        }

        $process = null;
        $home = null;
        $port = null;
        $apiKey = null;

        try {
            $zapPath = $this->resolveExecutable();

            if ($zapPath === null) {
                throw new RuntimeException(
                    'OWASP ZAP is not installed. Run backend/scripts/install-zap.ps1 or set ZAP_PATH to zap.bat/zap.sh.',
                );
            }

            $url = (string) ($request['url'] ?? '');
            $profile = (string) ($request['profile'] ?? 'baseline');
            $active = $profile === 'full';

            if ($active && ! (bool) config('scanner.zap.allow_active_scan', false)) {
                throw new RuntimeException(
                    'Active scanning is disabled on this server. Set ZAP_ALLOW_ACTIVE=true to enable it.',
                );
            }

            $this->store->update($id, [
                'status' => 'running',
                'progress' => 3,
                'message' => 'Preparing OWASP ZAP…',
                'started_at' => now()->toIso8601String(),
                'error' => null,
            ]);
            $this->store->appendLog($id, 'ZAP executable: '.$zapPath);
            $this->store->appendLog($id, 'Target: '.$url);
            $this->store->appendLog($id, 'Profile: '.($active ? 'full (spider + active)' : 'baseline (spider + passive)'));

            [$port, $apiKey, $home] = $this->prepareRuntime($id);
            $process = $this->startDaemon($id, $zapPath, $home, $port, $apiKey);
            $version = $this->waitForReady($id, $process, $port, $apiKey);

            $this->store->update($id, [
                'progress' => 10,
                'message' => "ZAP {$version} ready — starting spider…",
            ]);
            $this->store->appendLog($id, "ZAP {$version} ready on 127.0.0.1:{$port}.");

            $this->spider($id, $process, $port, $apiKey, $url);
            $this->waitForPassiveScan($id, $process, $port, $apiKey);

            if ($active) {
                $this->activeScan($id, $process, $port, $apiKey, $url);
            }

            $this->store->update($id, [
                'progress' => 96,
                'message' => 'Exporting ZAP report…',
            ]);
            $this->store->appendLog($id, 'Exporting the ZAP JSON report.');

            $report = $this->exportReport($port, $apiKey);
            $counts = $this->reportCounts($report);

            $this->store->writeReport($id, $report);
            $this->store->update($id, [
                'status' => 'completed',
                'progress' => 100,
                'message' => 'Scan complete',
                'report_available' => true,
                'alert_count' => $counts['alerts'],
                'instance_count' => $counts['instances'],
                'risk_counts' => $counts['risks'],
                'error' => null,
                'finished_at' => now()->toIso8601String(),
            ]);
            $this->store->appendLog(
                $id,
                "Scan complete: {$counts['alerts']} alert(s) across {$counts['instances']} instance(s).",
            );

            return true;
        } catch (Throwable $exception) {
            $this->store->appendLog($id, 'ERROR: '.$exception->getMessage());
            $this->store->update($id, [
                'status' => 'failed',
                'message' => 'Scan failed',
                'error' => $exception->getMessage(),
                'finished_at' => now()->toIso8601String(),
            ]);

            return false;
        } finally {
            if ($process instanceof Process) {
                $this->stopDaemon($id, $process, $port, $apiKey);
            }

            if ($home !== null && ! (bool) config('scanner.zap.keep_home', false)) {
                // Remove the whole per-scan runtime directory (ZAP home + temp).
                File::deleteDirectory(dirname($home));
            }

            $this->releaseLock($lock);
        }
    }

    /**
     * @return array{
     *     installed: bool,
     *     path: string|null,
     *     version: string|null,
     *     java: string|null,
     *     active_scan_enabled: bool,
     *     private_targets_allowed: bool,
     *     dispatch: string,
     * }
     */
    public function health(): array
    {
        $path = $this->resolveExecutable();
        $version = null;

        if ($path !== null) {
            $jars = glob(dirname($path).DIRECTORY_SEPARATOR.'zap-*.jar') ?: [];

            if ($jars !== []) {
                preg_match('/zap-(\d+\.\d+\.\d+)\.jar/i', basename($jars[0]), $matches);
                $version = $matches[1] ?? null;
            }
        }

        return [
            'installed' => $path !== null,
            'path' => $path,
            'version' => $version,
            'java' => $this->javaVersion($this->resolveJavaExecutable()),
            'active_scan_enabled' => (bool) config('scanner.zap.allow_active_scan', false),
            'private_targets_allowed' => (bool) config('scanner.zap.allow_private_targets', false),
            'dispatch' => (string) config('scanner.dispatch', 'background'),
        ];
    }

    public function resolveJavaExecutable(): ?string
    {
        $configured = config('scanner.zap.java_path');
        $candidates = [];

        if (is_string($configured) && trim($configured) !== '') {
            $candidates[] = trim($configured);
        }

        $javaHome = getenv('JAVA_HOME');

        if (is_string($javaHome) && $javaHome !== '') {
            $candidates[] = rtrim($javaHome, '/\\').DIRECTORY_SEPARATOR.'bin'.DIRECTORY_SEPARATOR.(PHP_OS_FAMILY === 'Windows' ? 'java.exe' : 'java');
        }

        if (PHP_OS_FAMILY === 'Windows') {
            $candidates[] = 'C:\\Program Files\\Common Files\\Oracle\\Java\\javapath\\java.exe';
            $candidates[] = 'C:\\Program Files\\Java\\jdk-*\\bin\\java.exe';
            $candidates[] = 'C:\\Program Files\\Java\\jre-*\\bin\\java.exe';
        } else {
            $candidates[] = '/usr/bin/java';
            $candidates[] = '/usr/local/bin/java';
        }

        foreach ($candidates as $candidate) {
            if (str_contains($candidate, '*')) {
                foreach (glob($candidate) ?: [] as $match) {
                    if (is_file($match)) {
                        return realpath($match) ?: $match;
                    }
                }

                continue;
            }

            if (is_file($candidate)) {
                return realpath($candidate) ?: $candidate;
            }
        }

        $locator = PHP_OS_FAMILY === 'Windows' ? 'where' : 'which';
        $process = new Process([$locator, PHP_OS_FAMILY === 'Windows' ? 'java.exe' : 'java']);
        $process->setTimeout(5);
        $process->run();

        if ($process->isSuccessful()) {
            $first = trim((string) strtok($process->getOutput(), "\r\n"));

            if ($first !== '' && is_file($first)) {
                return realpath($first) ?: $first;
            }
        }

        return null;
    }

    public function resolveExecutable(): ?string
    {
        $configured = config('scanner.zap.path');
        $candidates = [];

        if (is_string($configured) && trim($configured) !== '') {
            $candidates[] = trim($configured);
        }

        $candidates = array_merge($candidates, [
            base_path('tools/zap/ZAP_2.17.1/zap.bat'),
            base_path('tools/zap/ZAP_2.17.1/zap.sh'),
            base_path('tools/zap/zap.bat'),
            base_path('tools/zap/zap.sh'),
            'C:\\Program Files\\ZAP\\Zed Attack Proxy\\zap.bat',
            'C:\\Program Files\\OWASP\\Zed Attack Proxy\\zap.bat',
            '/usr/share/zaproxy/zap.sh',
            '/opt/zaproxy/zap.sh',
        ]);

        foreach ($candidates as $candidate) {
            if (is_dir($candidate)) {
                $candidate = rtrim($candidate, '/\\').DIRECTORY_SEPARATOR.(PHP_OS_FAMILY === 'Windows' ? 'zap.bat' : 'zap.sh');
            }

            if (is_file($candidate)) {
                return realpath($candidate) ?: $candidate;
            }
        }

        if (is_string($configured)
            && trim($configured) !== ''
            && ! str_contains($configured, '/')
            && ! str_contains($configured, '\\')) {
            $locator = PHP_OS_FAMILY === 'Windows' ? 'where' : 'which';
            $process = new Process([$locator, $configured]);
            $process->setTimeout(5);
            $process->run();

            if ($process->isSuccessful()) {
                $first = trim((string) strtok($process->getOutput(), "\r\n"));

                if ($first !== '' && is_file($first)) {
                    return realpath($first) ?: $first;
                }
            }
        }

        return null;
    }

    /**
     * @return array{0: int, 1: string, 2: string}
     */
    private function prepareRuntime(string $id): array
    {
        $runDirectory = storage_path('app/zap-runs/'.$id);
        $home = $runDirectory.DIRECTORY_SEPARATOR.'home';
        File::ensureDirectoryExists($home);
        File::ensureDirectoryExists($runDirectory.DIRECTORY_SEPARATOR.'tmp');

        $port = $this->findFreePort((int) config('scanner.zap.port', 8091), 50);
        $apiKey = (string) config('scanner.zap.api_key', 'gauge-zap');

        if ($apiKey === '' || $apiKey === 'gauge-zap') {
            $apiKey = 'gauge-'.$id;
        }

        return [$port, $apiKey, $home];
    }

    private function findFreePort(int $start, int $attempts): int
    {
        for ($port = $start; $port < $start + $attempts; $port++) {
            $socket = @fsockopen('127.0.0.1', $port, $errorCode, $errorMessage, 0.2);

            if ($socket === false) {
                return $port;
            }

            fclose($socket);
        }

        throw new RuntimeException('No free local port was available for OWASP ZAP.');
    }

    private function startDaemon(
        string $id,
        string $zapPath,
        string $home,
        int $port,
        string $apiKey,
    ): Process {
        $javaPath = $this->resolveJavaExecutable();

        if ($javaPath === null) {
            throw new RuntimeException(
                'Java 17 or newer is required by OWASP ZAP. Install Java or set JAVA_PATH to java.exe/java.',
            );
        }

        $jarPath = $this->resolveZapJar($zapPath);

        if ($jarPath === null) {
            throw new RuntimeException('The ZAP jar file was not found next to '.$zapPath.'.');
        }

        $arguments = [
            '-Xmx512m',
            '-jar', $jarPath,
            '-daemon',
            '-host', '127.0.0.1',
            '-port', (string) $port,
            '-dir', $home,
            '-config', 'api.key='.$apiKey,
            '-config', 'start.checkForUpdates=false',
            '-config', 'start.checkAddOnUpdates=false',
        ];

        $runDirectory = storage_path('app/zap-runs/'.$id);
        File::ensureDirectoryExists($runDirectory);
        $tempDirectory = $runDirectory.DIRECTORY_SEPARATOR.'tmp';
        File::ensureDirectoryExists($tempDirectory);

        $parts = array_merge([$javaPath], $arguments);

        $javaBinaryName = PHP_OS_FAMILY === 'Windows' ? 'java.exe' : 'java';
        $javaHome = dirname(dirname($javaPath));

        if (! is_file($javaHome.DIRECTORY_SEPARATOR.'bin'.DIRECTORY_SEPARATOR.$javaBinaryName)) {
            $configuredJavaHome = getenv('JAVA_HOME');
            $javaHome = is_string($configuredJavaHome)
                && is_file($configuredJavaHome.DIRECTORY_SEPARATOR.'bin'.DIRECTORY_SEPARATOR.$javaBinaryName)
                    ? $configuredJavaHome
                    : null;
        }

        $pathParts = [dirname($javaPath)];

        if ($javaHome !== null) {
            $pathParts[] = $javaHome.DIRECTORY_SEPARATOR.'bin';
        }

        $path = getenv('PATH');

        if (is_string($path) && $path !== '') {
            $pathParts[] = $path;
        }

        $environment = [
            'PATH' => implode(PATH_SEPARATOR, $pathParts),
            'USERPROFILE' => $runDirectory,
            'HOME' => $runDirectory,
            'TMP' => $tempDirectory,
            'TEMP' => $tempDirectory,
        ];

        if ($javaHome !== null) {
            $environment['JAVA_HOME'] = $javaHome;
        }

        $process = new Process($parts, dirname($zapPath), $this->mergeEnvironment(getenv(), $environment));
        $process->setTimeout(null);
        $process->setIdleTimeout(null);

        $this->store->appendLog($id, 'Starting ZAP: '.$process->getCommandLine());
        $process->start();

        return $process;
    }

    /**
     * @param  array<string, string>  $base
     * @param  array<string, string>  $overrides
     * @return array<string, string>
     */
    private function mergeEnvironment(array $base, array $overrides): array
    {
        $merged = $base;

        foreach ($overrides as $key => $value) {
            if (PHP_OS_FAMILY === 'Windows') {
                foreach (array_keys($merged) as $mergedKey) {
                    if ($mergedKey !== $key && strcasecmp((string) $mergedKey, (string) $key) === 0) {
                        unset($merged[$mergedKey]);
                    }
                }
            }

            $merged[$key] = $value;
        }

        return $merged;
    }

    private function resolveZapJar(string $zapPath): ?string
    {
        $directory = is_dir($zapPath) ? $zapPath : dirname($zapPath);
        $jars = glob($directory.DIRECTORY_SEPARATOR.'zap-*.jar') ?: [];

        return $jars[0] ?? null;
    }

    private function waitForReady(string $id, Process $process, int $port, string $apiKey): string
    {
        $timeout = (int) config('scanner.zap.startup_timeout', 90);
        $deadline = microtime(true) + $timeout;

        while (microtime(true) < $deadline) {
            $this->drainProcessOutput($id, $process);

            if (! $process->isRunning()) {
                throw new RuntimeException('ZAP exited before it became ready. Check the scan log for details.');
            }

            try {
                $data = $this->apiGet($port, '/JSON/core/view/version/', $apiKey, [], 3);
                $version = (string) ($data['version'] ?? '');

                if ($version !== '') {
                    return $version;
                }
            } catch (Throwable) {
                // ZAP is still starting; poll again.
            }

            usleep(1_000_000);
        }

        throw new RuntimeException("ZAP did not become ready within {$timeout} seconds.");
    }

    private function spider(string $id, Process $process, int $port, string $apiKey, string $url): void
    {
        $data = $this->apiGet($port, '/JSON/spider/action/scan/', $apiKey, [
            'url' => $url,
            'recurse' => 'true',
            'subtreeOnly' => 'false',
        ]);

        $scanId = (string) ($data['scan'] ?? '');

        if ($scanId === '') {
            throw new RuntimeException('ZAP did not return a spider scan id.');
        }

        $this->store->update($id, [
            'progress' => 15,
            'message' => 'Spidering target…',
        ]);
        $this->store->appendLog($id, 'Spider started (id '.$scanId.').');

        $this->pollScan(
            $id,
            $process,
            $port,
            $apiKey,
            '/JSON/spider/view/status/',
            $scanId,
            15,
            60,
            'Spidering',
            (int) config('scanner.zap.scan_timeout', 900),
        );

        $this->store->appendLog($id, 'Spider complete.');
    }

    private function waitForPassiveScan(string $id, Process $process, int $port, string $apiKey): void
    {
        $this->store->update($id, [
            'progress' => 62,
            'message' => 'Running passive scan…',
        ]);

        $timeout = (int) config('scanner.zap.scan_timeout', 900);
        $deadline = microtime(true) + $timeout;

        while (microtime(true) < $deadline) {
            $this->drainProcessOutput($id, $process);

            $data = $this->apiGet($port, '/JSON/pscan/view/recordsToScan/', $apiKey);
            $records = (int) ($data['recordsToScan'] ?? 0);

            if ($records === 0) {
                $this->store->appendLog($id, 'Passive scan complete.');

                return;
            }

            $this->store->update($id, [
                'progress' => 65,
                'message' => "Passive scan… {$records} record(s) remaining",
            ]);
            usleep(1_000_000);
        }

        throw new RuntimeException("The passive scan did not finish within {$timeout} seconds.");
    }

    private function activeScan(string $id, Process $process, int $port, string $apiKey, string $url): void
    {
        $data = $this->apiGet($port, '/JSON/ascan/action/scan/', $apiKey, [
            'url' => $url,
            'recurse' => 'true',
            'inScopeOnly' => 'false',
        ]);

        $scanId = (string) ($data['scan'] ?? '');

        if ($scanId === '') {
            throw new RuntimeException('ZAP did not return an active scan id.');
        }

        $this->store->update($id, [
            'progress' => 72,
            'message' => 'Active scanning…',
        ]);
        $this->store->appendLog($id, 'Active scan started (id '.$scanId.').');

        $this->pollScan(
            $id,
            $process,
            $port,
            $apiKey,
            '/JSON/ascan/view/status/',
            $scanId,
            72,
            95,
            'Active scanning',
            (int) config('scanner.zap.active_scan_timeout', 1800),
        );

        $this->store->appendLog($id, 'Active scan complete.');
    }

    private function pollScan(
        string $id,
        Process $process,
        int $port,
        string $apiKey,
        string $statusPath,
        string $scanId,
        int $fromProgress,
        int $toProgress,
        string $label,
        int $timeout,
    ): void {
        $deadline = microtime(true) + $timeout;
        $lastProgress = $fromProgress;

        while (microtime(true) < $deadline) {
            $this->drainProcessOutput($id, $process);

            $data = $this->apiGet($port, $statusPath, $apiKey, ['scanId' => $scanId]);
            $status = max(0, min(100, (int) ($data['status'] ?? 0)));
            $progress = $fromProgress + (int) round(($toProgress - $fromProgress) * ($status / 100));

            if ($progress > $lastProgress) {
                $lastProgress = $progress;
                $this->store->update($id, [
                    'progress' => $progress,
                    'message' => "{$label}… {$status}%",
                ]);
            }

            if ($status >= 100) {
                return;
            }

            usleep(1_000_000);
        }

        throw new RuntimeException("{$label} did not finish within {$timeout} seconds.");
    }

    private function exportReport(int $port, string $apiKey): string
    {
        $response = Http::timeout(60)->get(
            "http://127.0.0.1:{$port}/OTHER/core/other/jsonreport/",
            ['apikey' => $apiKey],
        );

        if (! $response->successful()) {
            throw new RuntimeException('ZAP could not export the JSON report (HTTP '.$response->status().').');
        }

        $body = $response->body();

        if (! is_array(json_decode($body, true))) {
            throw new RuntimeException('ZAP returned a report that is not valid JSON.');
        }

        return $body;
    }

    /**
     * @return array{alerts: int, instances: int, risks: array<string, int>}
     */
    private function reportCounts(string $report): array
    {
        $data = json_decode($report, true);
        $alerts = 0;
        $instances = 0;
        $risks = ['High' => 0, 'Medium' => 0, 'Low' => 0, 'Informational' => 0];

        foreach (($data['site'] ?? []) as $site) {
            foreach (($site['alerts'] ?? []) as $alert) {
                $alerts++;
                $instances += is_array($alert['instances'] ?? null) ? count($alert['instances']) : 0;

                $risk = match ((string) ($alert['riskcode'] ?? '0')) {
                    '3' => 'High',
                    '2' => 'Medium',
                    '1' => 'Low',
                    default => 'Informational',
                };

                $risks[$risk]++;
            }
        }

        return ['alerts' => $alerts, 'instances' => $instances, 'risks' => $risks];
    }

    /**
     * @param  array<string, mixed>  $params
     * @return array<string, mixed>
     */
    private function apiGet(
        int $port,
        string $path,
        string $apiKey,
        array $params = [],
        int $timeout = 15,
    ): array {
        $response = Http::timeout($timeout)
            ->acceptJson()
            ->get("http://127.0.0.1:{$port}{$path}", array_merge($params, ['apikey' => $apiKey]));

        if (! $response->successful()) {
            $message = $response->json('message') ?? $response->body();

            throw new RuntimeException(
                "ZAP API {$path} failed (HTTP {$response->status()}): ".mb_substr((string) $message, 0, 300),
            );
        }

        $data = $response->json();

        if (! is_array($data)) {
            throw new RuntimeException("ZAP API {$path} returned an invalid response.");
        }

        if (isset($data['code'], $data['message'])) {
            throw new RuntimeException("ZAP API {$path}: {$data['message']}");
        }

        return $data;
    }

    private function drainProcessOutput(string $id, Process $process): void
    {
        try {
            $chunks = [
                $process->getIncrementalOutput(),
                $process->getIncrementalErrorOutput(),
            ];
        } catch (Throwable) {
            return;
        }

        foreach ($chunks as $chunk) {
            if (! is_string($chunk) || trim($chunk) === '') {
                continue;
            }

            foreach (preg_split('/\R/', $chunk) ?: [] as $line) {
                $line = trim($line);

                if ($line !== '') {
                    $this->store->appendLog($id, $line);
                }
            }
        }
    }

    private function stopDaemon(string $id, Process $process, ?int $port, ?string $apiKey): void
    {
        if ($port !== null && $apiKey !== null) {
            try {
                $this->apiGet($port, '/JSON/core/action/shutdown/', $apiKey, [], 3);
            } catch (Throwable) {
                // ZAP may already be stopped, or the API may not answer during shutdown.
            }
        }

        $deadline = microtime(true) + 10;

        while ($process->isRunning() && microtime(true) < $deadline) {
            $this->drainProcessOutput($id, $process);
            usleep(250_000);
        }

        if ($process->isRunning()) {
            if (PHP_OS_FAMILY === 'Windows') {
                $pid = $process->getPid();

                if ($pid !== null) {
                    $kill = new Process(['taskkill', '/F', '/T', '/PID', (string) $pid]);
                    $kill->setTimeout(10);

                    try {
                        $kill->run();
                    } catch (Throwable) {
                        // Fall through to Symfony's stop().
                    }
                }
            }
        }

        // Close process pipes/handles whether ZAP shut itself down or not.
        $process->stop(0);

        $this->store->appendLog($id, 'ZAP stopped.');
    }

    /**
     * @return resource|null
     */
    private function acquireLock()
    {
        $path = storage_path('app/scans/.zap.lock');
        File::ensureDirectoryExists(dirname($path));

        $handle = fopen($path, 'c');

        if ($handle === false) {
            return null;
        }

        if (! flock($handle, LOCK_EX | LOCK_NB)) {
            fclose($handle);

            return null;
        }

        return $handle;
    }

    /**
     * @param  resource|null  $lock
     */
    private function releaseLock($lock): void
    {
        if (is_resource($lock)) {
            flock($lock, LOCK_UN);
            fclose($lock);
        }
    }

    private function javaVersion(?string $javaPath): ?string
    {
        if ($javaPath === null) {
            return null;
        }

        $process = new Process([$javaPath, '-version']);
        $process->setTimeout(5);

        try {
            $process->run();
        } catch (Throwable) {
            return null;
        }

        $output = $process->getErrorOutput().$process->getOutput();

        if (preg_match('/version "([^"]+)"/', $output, $matches) === 1) {
            return $matches[1];
        }

        return null;
    }
}
