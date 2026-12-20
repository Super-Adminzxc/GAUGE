<?php

namespace App\Services\Scanning;

use Illuminate\Support\Facades\File;
use RuntimeException;
use stdClass;
use Symfony\Component\Process\Process;
use Throwable;

/**
 * Runs a bounded, fixed-profile SSLyze TLS configuration scan against a single
 * authorized HTTP(S) host:port target.
 *
 * Only the fixed scan flag list below is used. It replaces the legacy
 * `--regular` shortcut, which SSLyze removed in 5.0. Every argument is passed
 * as a separate argv entry to Symfony Process; no shell concatenation or
 * user-controlled flags are ever permitted.
 */
class SslyzeScanner
{
    /**
     * Fixed SSLyze 7 scan commands equivalent to the legacy `--regular`
     * profile plus TLS 1.3 early data. Covers every check the parser reads.
     *
     * @var list<string>
     */
    private const SCAN_FLAGS = [
        '--certinfo',
        '--sslv2',
        '--sslv3',
        '--tlsv1',
        '--tlsv1_1',
        '--tlsv1_2',
        '--tlsv1_3',
        '--compression',
        '--early_data',
        '--openssl_ccs',
        '--heartbleed',
        '--robot',
        '--reneg',
        '--resum',
        '--fallback',
        '--supported_groups',
    ];

    public function __construct(private readonly SslyzeScanStore $store) {}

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
                'progress' => 100,
                'message' => 'Another SSLyze scan is already running.',
                'error' => 'Another SSLyze scan is already running.',
                'report_available' => false,
                'finished_at' => now()->toIso8601String(),
            ]);

            return false;
        }

        $temporaryDirectory = null;
        $rawUrl = (string) ($request['url'] ?? '');
        $sanitizedUrl = $this->bestEffortSanitizeUrl($rawUrl);

        try {
            $this->store->update($id, [
                'status' => 'running',
                'progress' => 3,
                'message' => 'Preparing SSLyze...',
                'started_at' => now()->toIso8601String(),
                'error' => null,
            ]);

            $sslyzePath = $this->resolveExecutable();

            if ($sslyzePath === null) {
                throw new RuntimeException(
                    'SSLyze is not installed. Set SSLYZE_PATH or install SSLyze and make sslyze available on PATH.',
                );
            }

            $url = $this->validateUrl($rawUrl);
            $sanitizedUrl = $url['sanitized'];
            $timeout = max(1, (int) config('scanner.sslyze.timeout', 300));

            $temporaryDirectory = storage_path('app/sslyze-runs/'.$id);
            File::ensureDirectoryExists($temporaryDirectory);
            $reportPath = $temporaryDirectory.DIRECTORY_SEPARATOR.'report.json';

            $arguments = [
                $sslyzePath,
                '--json_out',
                $reportPath,
                ...self::SCAN_FLAGS,
                $url['target'],
            ];

            $this->store->update($id, [
                'progress' => 15,
                'message' => 'Running TLS configuration checks...',
            ]);

            $this->store->appendLog($id, 'SSLyze executable: '.$sslyzePath);
            $this->store->appendLog($id, 'Target: '.$sanitizedUrl);
            $this->store->appendLog(
                $id,
                sprintf(
                    'Starting SSLyze: %s --json_out report.json %s %s',
                    basename($sslyzePath),
                    implode(' ', self::SCAN_FLAGS),
                    $url['target'],
                ),
            );

            $successful = $this->executeSslyze($arguments, $timeout, $id, $rawUrl, $sanitizedUrl);

            if (! $successful) {
                throw new RuntimeException('SSLyze did not complete successfully.');
            }

            if (! is_file($reportPath)) {
                throw new RuntimeException('SSLyze did not produce a report file.');
            }

            $maxBytes = max(1, (int) config('scanner.sslyze.max_report_bytes', 10 * 1024 * 1024));
            $fileSize = filesize($reportPath);

            if (! is_int($fileSize) || $fileSize > $maxBytes) {
                throw new RuntimeException('SSLyze produced a report larger than the allowed limit.');
            }

            $report = file_get_contents($reportPath);

            if (! is_string($report)) {
                throw new RuntimeException('SSLyze report could not be read.');
            }

            $summary = $this->analyzeReport($report);

            $this->store->writeReportJson($id, $report);
            $this->store->update($id, [
                'status' => 'completed',
                'progress' => 100,
                'message' => 'Scan complete',
                'report_available' => true,
                'error' => null,
                'finished_at' => now()->toIso8601String(),
            ]);
            $this->store->appendLog(
                $id,
                sprintf('Scan complete: %d server scan result(s) validated.', $summary['server_count']),
            );

            return true;
        } catch (Throwable $exception) {
            $safeMessage = $this->sanitizeSensitiveText($exception->getMessage(), $rawUrl, $sanitizedUrl);

            $this->store->appendLog($id, 'ERROR: '.$safeMessage);
            $this->store->update($id, [
                'status' => 'failed',
                'progress' => 100,
                'message' => 'Scan failed',
                'report_available' => false,
                'error' => $safeMessage,
                'finished_at' => now()->toIso8601String(),
            ]);

            return false;
        } finally {
            if ($temporaryDirectory !== null) {
                try {
                    File::deleteDirectory($temporaryDirectory);
                } catch (Throwable) {
                    // Temporary cleanup failures must not change the scan result.
                }
            }

            $this->releaseLock($lock);
        }
    }

    /**
     * @return array{
     *     installed: bool,
     *     path: string|null,
     *     version: string|null,
     *     dispatch: string,
     *     timeout: int,
     *     profile: string,
     *     private_targets_allowed: bool,
     * }
     */
    public function health(): array
    {
        $path = $this->resolveExecutable();

        return [
            'installed' => $path !== null,
            'path' => $path,
            'version' => $path !== null ? $this->version($path) : null,
            'dispatch' => (string) config('scanner.dispatch', 'background'),
            'timeout' => max(1, (int) config('scanner.sslyze.timeout', 300)),
            'profile' => 'tls',
            'private_targets_allowed' => (bool) config('scanner.sslyze.allow_private_targets', false),
        ];
    }

    public function resolveExecutable(): ?string
    {
        $configured = config('scanner.sslyze.path');
        $candidates = [];

        if (is_string($configured) && trim($configured) !== '') {
            $candidates[] = trim($configured);
        }

        if (PHP_OS_FAMILY !== 'Windows') {
            $candidates[] = '/usr/bin/sslyze';
            $candidates[] = '/usr/local/bin/sslyze';
            $candidates[] = '/opt/homebrew/bin/sslyze';
        }

        foreach ($candidates as $candidate) {
            if ($this->isExecutableFile($candidate)) {
                return realpath($candidate) ?: $candidate;
            }
        }

        $locator = PHP_OS_FAMILY === 'Windows' ? 'where' : 'which';
        $names = PHP_OS_FAMILY === 'Windows' ? ['sslyze.exe', 'sslyze'] : ['sslyze'];

        foreach ($names as $name) {
            $process = new Process([$locator, $name]);
            $process->setTimeout(5);

            try {
                $process->run();
            } catch (Throwable) {
                continue;
            }

            if (! $process->isSuccessful()) {
                continue;
            }

            $first = trim((string) strtok($process->getOutput(), "\r\n"));

            if ($first !== '' && $this->isExecutableFile($first)) {
                return realpath($first) ?: $first;
            }
        }

        return null;
    }

    /**
     * Validate an SSLyze JSON report. Raw bytes are preserved unchanged.
     *
     * @return array{server_count: int}
     */
    public function analyzeReport(string $report): array
    {
        $maxBytes = max(1, (int) config('scanner.sslyze.max_report_bytes', 10 * 1024 * 1024));

        if (strlen($report) > $maxBytes) {
            throw new RuntimeException('SSLyze produced a report larger than the allowed limit.');
        }

        $decoded = json_decode($report);

        if (json_last_error() !== JSON_ERROR_NONE) {
            throw new RuntimeException('SSLyze produced malformed JSON.');
        }

        if (! $decoded instanceof stdClass) {
            throw new RuntimeException('SSLyze produced a report that is not a JSON object.');
        }

        $serverResults = $decoded->server_scan_results ?? null;

        if (! is_array($serverResults) || $serverResults === []) {
            throw new RuntimeException('SSLyze report does not contain any server scan results.');
        }

        foreach ($serverResults as $index => $entry) {
            $position = (int) $index + 1;

            if (! $entry instanceof stdClass) {
                throw new RuntimeException("SSLyze server scan result {$position} is not a JSON object.");
            }

            $location = $entry->server_location ?? null;

            if (! $location instanceof stdClass) {
                throw new RuntimeException("SSLyze server scan result {$position} is missing its server location.");
            }

            $host = $this->reportLocationHost($location);

            if ($host === null) {
                throw new RuntimeException("SSLyze server scan result {$position} is missing a hostname.");
            }

            $port = $this->reportLocationPort($location);

            if ($port === null) {
                throw new RuntimeException("SSLyze server scan result {$position} has an invalid port.");
            }

            $connectivityStatus = $entry->connectivity_status ?? null;

            if (! is_string($connectivityStatus) || trim($connectivityStatus) === '') {
                throw new RuntimeException("SSLyze server scan result {$position} is missing a connectivity status.");
            }

            if ($connectivityStatus !== 'COMPLETED') {
                throw new RuntimeException("SSLyze did not complete the TLS scan for {$host}:{$port} ({$connectivityStatus}).");
            }

            if (property_exists($entry, 'connectivity_error_trace') && $entry->connectivity_error_trace !== null) {
                $trace = $entry->connectivity_error_trace;

                if (! is_string($trace) || trim($trace) !== '') {
                    throw new RuntimeException("SSLyze could not connect to {$host}:{$port}.");
                }
            }

            if (! property_exists($entry, 'scan_result') || $entry->scan_result === null) {
                throw new RuntimeException("SSLyze report is missing scan results for {$host}:{$port}.");
            }

            if (! $entry->scan_result instanceof stdClass) {
                throw new RuntimeException("SSLyze server scan result {$position} has an invalid scan result.");
            }
        }

        return ['server_count' => count($serverResults)];
    }

    /**
     * Run SSLyze and capture bounded, sanitized output into the scan log.
     *
     * @param  list<string>  $arguments
     */
    protected function executeSslyze(array $arguments, int $timeout, string $id, string $rawUrl, string $sanitizedUrl): bool
    {
        $process = new Process($arguments, base_path(), $this->environment());
        $process->setTimeout($timeout);
        $process->setIdleTimeout($timeout);

        try {
            $process->run();
        } finally {
            if ($process->isRunning()) {
                $this->terminate($process);
            }

            $this->captureOutput($id, $process->getOutput(), $process->getErrorOutput(), $rawUrl, $sanitizedUrl);
        }

        return $process->isSuccessful();
    }

    /**
     * @return array{target: string, scheme: string, host: string, port: int, sanitized: string}
     */
    private function validateUrl(string $url): array
    {
        if ($url === '' || trim($url) !== $url) {
            throw new RuntimeException('The scan target URL is empty or contains invalid whitespace.');
        }

        if (strlen($url) > 2048) {
            throw new RuntimeException('The scan target URL is too long.');
        }

        if (str_starts_with($url, '-')) {
            throw new RuntimeException('The scan target URL must not start with a hyphen.');
        }

        if (preg_match('/[\s\x00-\x1f\x7f;\|`$<>\(\)\{\}\\\\"\'^!]/', $url) === 1) {
            throw new RuntimeException('The scan target URL contains disallowed characters.');
        }

        if (str_contains($url, '#')) {
            throw new RuntimeException('The scan target URL must not include a fragment.');
        }

        $parts = parse_url($url);

        if (! is_array($parts)) {
            throw new RuntimeException('The scan target URL is not valid.');
        }

        if (array_key_exists('user', $parts) || array_key_exists('pass', $parts)) {
            throw new RuntimeException('The scan target URL must not include credentials.');
        }

        $scheme = strtolower((string) ($parts['scheme'] ?? ''));

        if (! in_array($scheme, ['http', 'https'], true)) {
            throw new RuntimeException('Only HTTP and HTTPS targets can be scanned.');
        }

        $rawHost = $parts['host'] ?? null;

        if (! is_string($rawHost) || trim($rawHost) === '') {
            throw new RuntimeException('The scan target URL does not include a valid host.');
        }

        $normalizedHost = strtolower(rtrim(trim($rawHost), '.'));
        $bareHost = trim($normalizedHost, '[]');

        if ($bareHost === '') {
            throw new RuntimeException('The scan target URL does not include a valid host.');
        }

        $isIpv6 = filter_var($bareHost, FILTER_VALIDATE_IP, FILTER_FLAG_IPV6) !== false;
        $isIpv4 = filter_var($bareHost, FILTER_VALIDATE_IP, FILTER_FLAG_IPV4) !== false;

        if (! $isIpv4 && ! $isIpv6) {
            if (strlen($bareHost) > 253 || str_contains($bareHost, '..')) {
                throw new RuntimeException('The scan target host is not a valid hostname or IP address.');
            }

            foreach (explode('.', $bareHost) as $label) {
                if ($label === '' || strlen($label) > 63 || preg_match('/^[a-z0-9](?:[a-z0-9-]*[a-z0-9])?$/', $label) !== 1) {
                    throw new RuntimeException('The scan target host is not a valid hostname or IP address.');
                }
            }
        }

        if (array_key_exists('port', $parts)) {
            $port = $parts['port'];

            if (! is_int($port) || $port < 1 || $port > 65535) {
                throw new RuntimeException('The scan target port is not valid.');
            }
        } else {
            $port = $scheme === 'https' ? 443 : 80;
        }

        $hostForTarget = $isIpv6 ? '['.$bareHost.']' : $bareHost;

        return [
            'target' => $hostForTarget.':'.$port,
            'scheme' => $scheme,
            'host' => $hostForTarget,
            'port' => $port,
            'sanitized' => "{$scheme}://{$hostForTarget}:{$port}",
        ];
    }

    private function bestEffortSanitizeUrl(string $url): string
    {
        $parts = parse_url(trim($url));

        if (! is_array($parts) || ! isset($parts['scheme'], $parts['host'])) {
            return '<redacted-url>';
        }

        $scheme = strtolower((string) $parts['scheme']);
        $host = strtolower((string) $parts['host']);
        $port = isset($parts['port']) && is_int($parts['port']) ? ':'.$parts['port'] : '';

        return "{$scheme}://{$host}{$port}";
    }

    private function sanitizeSensitiveText(string $text, string $rawUrl, string $sanitizedUrl): string
    {
        $sanitized = $text;

        if ($rawUrl !== '') {
            $sanitized = str_replace($rawUrl, $sanitizedUrl, $sanitized);
        }

        // Redact embedded credentials and query/fragment portions of any URLs in process output or exception text.
        $sanitized = (string) preg_replace('~(https?://)([^/\s@]+@)~i', '$1<redacted>@', $sanitized);
        $sanitized = (string) preg_replace('~(https?://[^\s?#]+)[?#][^\s"\']*~i', '$1', $sanitized);

        return $sanitized;
    }

    private function reportLocationHost(stdClass $location): ?string
    {
        foreach (['hostname', 'host'] as $key) {
            if (property_exists($location, $key)) {
                $value = $location->{$key};

                if (is_string($value) && trim($value) !== '') {
                    return trim($value);
                }
            }
        }

        return null;
    }

    private function reportLocationPort(stdClass $location): ?int
    {
        if (! property_exists($location, 'port')) {
            return null;
        }

        $port = $location->port;

        if (is_int($port)) {
            return $port >= 1 && $port <= 65535 ? $port : null;
        }

        if (is_string($port) && ctype_digit($port)) {
            $numericPort = (int) $port;

            return $numericPort >= 1 && $numericPort <= 65535 ? $numericPort : null;
        }

        return null;
    }

    private function isExecutableFile(string $path): bool
    {
        if (! is_file($path) || ! is_readable($path)) {
            return false;
        }

        if (PHP_OS_FAMILY === 'Windows') {
            return true;
        }

        return is_executable($path);
    }

    /**
     * @return array<string, string>
     */
    private function environment(): array
    {
        $tempDirectory = storage_path('app/tmp');
        File::ensureDirectoryExists($tempDirectory);

        return $this->mergeEnvironment(getenv(), [
            'TMP' => $tempDirectory,
            'TEMP' => $tempDirectory,
            'TMPDIR' => $tempDirectory,
        ]);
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

    private function captureOutput(string $id, string $output, string $errorOutput, string $rawUrl, string $sanitizedUrl): void
    {
        $text = $output.$errorOutput;

        if (trim($text) === '') {
            return;
        }

        $inspected = 0;

        foreach (preg_split('/\R/', $text) ?: [] as $line) {
            $line = trim($line);

            if ($line === '') {
                continue;
            }

            $safeLine = $this->sanitizeSensitiveText($line, $rawUrl, $sanitizedUrl);
            $this->store->appendLog($id, mb_substr($safeLine, 0, 500));
            $inspected++;

            if ($inspected >= 60) {
                break;
            }
        }
    }

    private function terminate(Process $process): void
    {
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

        $process->stop(0);
    }

    private function version(string $path): ?string
    {
        $process = new Process([$path, '--version']);
        $process->setTimeout(5);

        try {
            $process->run();
        } catch (Throwable) {
            return null;
        }

        if (! $process->isSuccessful()) {
            return null;
        }

        $output = $process->getOutput().$process->getErrorOutput();

        if (preg_match('/SSLyze\s+v?([0-9]+(?:\.[0-9]+)+)/i', $output, $matches) === 1) {
            return $matches[1];
        }

        if (preg_match('/\bv?([0-9]+\.[0-9]+\.[0-9][^\s]*)/', $output, $matches) === 1) {
            return $matches[1];
        }

        $first = trim((string) strtok($output, "\r\n"));

        return $first !== '' ? mb_substr($first, 0, 120) : null;
    }

    /**
     * @return resource|null
     */
    private function acquireLock()
    {
        $path = storage_path('app/scans/.sslyze.lock');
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
}
