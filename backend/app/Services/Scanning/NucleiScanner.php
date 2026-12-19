<?php

namespace App\Services\Scanning;

use Illuminate\Support\Facades\File;
use RuntimeException;
use Symfony\Component\Process\Process;
use Throwable;

/**
 * Runs a bounded, non-DAST Nuclei scan against a single authorized HTTP(S) URL.
 *
 * Only a fixed safe template tag allow-list (`cve,exposure,misconfig,tech`) is
 * used, with Interactsh and redirects disabled. Every argument is passed as a
 * separate argv entry to Symfony Process; no shell concatenation or user-controlled
 * flags are ever permitted.
 */
class NucleiScanner
{
    public function __construct(private readonly NucleiScanStore $store) {}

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
                'message' => 'Another Nuclei scan is already running.',
                'error' => 'Another Nuclei scan is already running. Wait for it to finish and try again.',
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
                'message' => 'Preparing Nuclei…',
                'started_at' => now()->toIso8601String(),
                'error' => null,
            ]);

            $nucleiPath = $this->resolveExecutable();

            if ($nucleiPath === null) {
                throw new RuntimeException(
                    'Nuclei is not installed. Set NUCLEI_PATH or install Nuclei and make nuclei available on PATH.',
                );
            }

            $url = $this->validateUrl($rawUrl);
            $sanitizedUrl = $this->sanitizeUrlForLog($url);
            $templates = $this->validatedTemplatesPath();
            $tags = (string) config('scanner.nuclei.tags', 'cve,exposure,misconfig,tech');
            $timeout = max(1, (int) config('scanner.nuclei.timeout', 600));

            $this->store->appendLog($id, 'Nuclei executable: '.$nucleiPath);
            $this->store->appendLog($id, 'Target: '.$sanitizedUrl);
            $this->store->appendLog($id, 'Profile: safe ('.$tags.')');

            $temporaryDirectory = storage_path('app/nuclei-runs/'.$id);
            File::ensureDirectoryExists($temporaryDirectory);
            $reportPath = $temporaryDirectory.DIRECTORY_SEPARATOR.'report.jsonl';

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
                '-tags', $tags,
                '-severity', 'info,low,medium,high,critical',
                '-timeout', '10',
                '-retries', '1',
                '-rate-limit', '50',
            ];

            if ($templates !== null) {
                $arguments[] = '-t';
                $arguments[] = $templates;
            }

            $this->store->update($id, [
                'progress' => 15,
                'message' => 'Running safe Nuclei templates...',
            ]);

            $this->store->appendLog(
                $id,
                sprintf(
                    'Starting Nuclei: %s -u %s -jsonl -silent -no-color -disable-update-check -no-interactsh -disable-redirects -tags %s -severity info,low,medium,high,critical -timeout 10 -retries 1 -rate-limit 50%s',
                    basename($nucleiPath),
                    $sanitizedUrl,
                    $tags,
                    $templates !== null ? ' -t <configured-templates>' : '',
                ),
            );

            $successful = $this->executeNuclei($arguments, $timeout, $id, $url, $sanitizedUrl);

            if (! $successful) {
                throw new RuntimeException('Nuclei did not complete successfully.');
            }

            $report = '';

            if (is_file($reportPath)) {
                $maxBytes = max(1, (int) config('scanner.nuclei.max_report_bytes', 10 * 1024 * 1024));
                $fileSize = filesize($reportPath);

                if (is_int($fileSize) && $fileSize > $maxBytes) {
                    throw new RuntimeException('Nuclei produced a report larger than the allowed limit.');
                }

                $report = (string) file_get_contents($reportPath);
            }

            $counts = $this->analyzeReport($report);

            $this->store->writeReportJsonl($id, $report);
            $this->store->update($id, [
                'status' => 'completed',
                'progress' => 100,
                'message' => 'Scan complete',
                'report_available' => true,
                'result_count' => $counts['result_count'],
                'critical_count' => $counts['critical_count'],
                'high_count' => $counts['high_count'],
                'medium_count' => $counts['medium_count'],
                'low_count' => $counts['low_count'],
                'info_count' => $counts['info_count'],
                'error' => null,
                'finished_at' => now()->toIso8601String(),
            ]);
            $this->store->appendLog(
                $id,
                "Scan complete: {$counts['result_count']} result(s).",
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
     *     templates: string|null,
     *     tags: string,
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
            'timeout' => max(1, (int) config('scanner.nuclei.timeout', 600)),
            'templates' => $this->configuredTemplates(),
            'tags' => (string) config('scanner.nuclei.tags', 'cve,exposure,misconfig,tech'),
            'private_targets_allowed' => (bool) config('scanner.nuclei.allow_private_targets', false),
        ];
    }

    public function resolveExecutable(): ?string
    {
        $configured = config('scanner.nuclei.path');
        $candidates = [];

        if (is_string($configured) && trim($configured) !== '') {
            $candidates[] = trim($configured);
        }

        if (PHP_OS_FAMILY !== 'Windows') {
            $candidates[] = '/usr/bin/nuclei';
            $candidates[] = '/usr/local/bin/nuclei';
            $candidates[] = '/opt/homebrew/bin/nuclei';
        }

        foreach ($candidates as $candidate) {
            if (is_file($candidate)) {
                return realpath($candidate) ?: $candidate;
            }
        }

        $locator = PHP_OS_FAMILY === 'Windows' ? 'where' : 'which';
        $names = PHP_OS_FAMILY === 'Windows' ? ['nuclei.exe', 'nuclei'] : ['nuclei'];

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

            if ($first !== '' && is_file($first)) {
                return realpath($first) ?: $first;
            }
        }

        return null;
    }

    /**
     * Validate and count a Nuclei JSONL report.
     *
     * @return array{
     *     result_count: int,
     *     critical_count: int,
     *     high_count: int,
     *     medium_count: int,
     *     low_count: int,
     *     info_count: int,
     * }
     */
    public function analyzeReport(string $report): array
    {
        $maxBytes = max(1, (int) config('scanner.nuclei.max_report_bytes', 10 * 1024 * 1024));

        if (strlen($report) > $maxBytes) {
            throw new RuntimeException('Nuclei produced a report larger than the allowed limit.');
        }

        $counts = [
            'result_count' => 0,
            'critical_count' => 0,
            'high_count' => 0,
            'medium_count' => 0,
            'low_count' => 0,
            'info_count' => 0,
        ];

        if (trim($report) === '') {
            return $counts;
        }

        $maxResults = max(1, (int) config('scanner.nuclei.max_results', 5000));
        $lines = preg_split('/\r\n|\n|\r/', $report) ?: [];
        $nonBlankCount = 0;

        foreach ($lines as $index => $rawLine) {
            $line = trim($rawLine);

            if ($line === '') {
                continue;
            }

            $nonBlankCount++;

            if ($nonBlankCount > $maxResults) {
                throw new RuntimeException('Nuclei produced more results than the allowed limit.');
            }

            $lineNumber = $index + 1;
            $record = json_decode($line, true);

            if (json_last_error() !== JSON_ERROR_NONE) {
                throw new RuntimeException("Nuclei produced malformed JSONL (line {$lineNumber}).");
            }

            if (! is_array($record) || array_is_list($record)) {
                throw new RuntimeException("Nuclei produced a non-object JSONL record (line {$lineNumber}).");
            }

            $templateId = $record['template-id'] ?? null;

            if (! is_string($templateId) || trim($templateId) === '') {
                throw new RuntimeException("Nuclei JSONL record is missing template-id (line {$lineNumber}).");
            }

            $info = $record['info'] ?? null;

            if (! is_array($info) || array_is_list($info)) {
                throw new RuntimeException("Nuclei JSONL record is missing info metadata (line {$lineNumber}).");
            }

            $name = $info['name'] ?? null;
            $severity = $info['severity'] ?? null;

            if (! is_string($name) || trim($name) === '' || ! is_string($severity) || trim($severity) === '') {
                throw new RuntimeException("Nuclei JSONL record is missing info.name or info.severity (line {$lineNumber}).");
            }

            $matchedAt = $record['matched-at'] ?? null;
            $host = $record['host'] ?? null;
            $hasLocation = (is_string($matchedAt) && trim($matchedAt) !== '')
                || (is_string($host) && trim($host) !== '');

            if (! $hasLocation) {
                throw new RuntimeException("Nuclei JSONL record is missing matched-at or host (line {$lineNumber}).");
            }

            $counts['result_count']++;

            match (strtolower(trim($severity))) {
                'critical' => $counts['critical_count']++,
                'high' => $counts['high_count']++,
                'medium' => $counts['medium_count']++,
                'low' => $counts['low_count']++,
                default => $counts['info_count']++,
            };
        }

        return $counts;
    }

    /**
     * Run Nuclei and capture bounded, sanitized output into the scan log.
     *
     * @param  list<string>  $arguments
     */
    protected function executeNuclei(array $arguments, int $timeout, string $id, string $rawUrl, string $sanitizedUrl): bool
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

    private function validateUrl(string $url): string
    {
        if ($url === '' || trim($url) !== $url) {
            throw new RuntimeException('The scan target URL is empty or contains invalid whitespace.');
        }

        if (str_starts_with($url, '-')) {
            throw new RuntimeException('The scan target URL must not start with a hyphen.');
        }

        if (preg_match('/[\s\x00-\x1f\x7f;\|`$<>\(\)\{\}\\\\"\'^!]/', $url) === 1) {
            throw new RuntimeException('The scan target URL contains disallowed characters.');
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

        $host = $parts['host'] ?? null;

        if (! is_string($host) || trim($host) === '') {
            throw new RuntimeException('The scan target URL does not include a valid host.');
        }

        $normalizedHost = strtolower(rtrim(trim($host), '.'));
        $bareHost = trim($normalizedHost, '[]');

        if (filter_var($bareHost, FILTER_VALIDATE_IP) === false) {
            if (str_contains($bareHost, '..') || preg_match('/^[a-z0-9](?:[a-z0-9.-]*[a-z0-9])?$/', $bareHost) !== 1) {
                throw new RuntimeException('The scan target host is not a valid hostname or IP address.');
            }
        }

        if (isset($parts['port']) && ($parts['port'] < 1 || $parts['port'] > 65535)) {
            throw new RuntimeException('The scan target port is not valid.');
        }

        return $url;
    }

    private function sanitizeUrlForLog(string $url): string
    {
        $parts = parse_url($url);

        if (! is_array($parts) || ! isset($parts['scheme'], $parts['host'])) {
            return '<redacted-url>';
        }

        $scheme = strtolower((string) $parts['scheme']);
        $host = strtolower((string) $parts['host']);
        $port = isset($parts['port']) ? ':'.$parts['port'] : '';
        $path = isset($parts['path']) ? (string) $parts['path'] : '';

        return "{$scheme}://{$host}{$port}{$path}";
    }

    private function bestEffortSanitizeUrl(string $url): string
    {
        $parts = parse_url(trim($url));

        if (! is_array($parts) || ! isset($parts['scheme'], $parts['host'])) {
            return '<redacted-url>';
        }

        return $this->sanitizeUrlForLog(trim($url));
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

    private function configuredTemplates(): ?string
    {
        $configured = config('scanner.nuclei.templates');

        if (! is_string($configured) || trim($configured) === '') {
            return null;
        }

        return trim($configured);
    }

    private function validatedTemplatesPath(): ?string
    {
        $templates = $this->configuredTemplates();

        if ($templates === null) {
            return null;
        }

        if ((! is_dir($templates) && ! is_file($templates)) || ! is_readable($templates)) {
            throw new RuntimeException('Configured NUCLEI_TEMPLATES path does not exist or is not readable.');
        }

        return realpath($templates) ?: $templates;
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
        $process = new Process([$path, '-version']);
        $process->setTimeout(5);

        try {
            $process->run();
        } catch (Throwable) {
            return null;
        }

        $output = $process->getOutput().$process->getErrorOutput();

        if (preg_match('/Nuclei Engine Version:\s*v?([0-9][^\s]*)/i', $output, $matches) === 1) {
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
        $path = storage_path('app/scans/.nuclei.lock');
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
