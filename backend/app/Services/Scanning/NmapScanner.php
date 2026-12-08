<?php

namespace App\Services\Scanning;

use DOMDocument;
use Illuminate\Support\Facades\File;
use RuntimeException;
use Symfony\Component\Process\Process;
use Throwable;

/**
 * Runs a minimal, non-intrusive Nmap host/port discovery scan.
 *
 * Only a single host derived from a scope-checked HTTP(S) URL is scanned.
 * The target and every option are passed as a separate argv entry; no user
 * input is ever concatenated into a shell command or used as an Nmap flag.
 */
class NmapScanner
{
    private const MAX_REPORT_BYTES = 10 * 1024 * 1024;

    public function __construct(private readonly NmapScanStore $store) {}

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

        $temporaryDirectory = null;

        try {
            $nmapPath = $this->resolveExecutable();

            if ($nmapPath === null) {
                throw new RuntimeException(
                    'Nmap is not installed. Set NMAP_PATH or install Nmap and make nmap available on PATH.',
                );
            }

            $url = (string) ($request['url'] ?? '');
            $host = $this->hostFromUrl($url);
            $timeout = max(30, (int) config('scanner.nmap.timeout', 300));

            $this->store->update($id, [
                'status' => 'running',
                'progress' => 3,
                'message' => 'Preparing Nmap…',
                'started_at' => now()->toIso8601String(),
                'error' => null,
            ]);
            $this->store->appendLog($id, 'Nmap executable: '.$nmapPath);
            $this->store->appendLog($id, 'Target host: '.$host);
            $this->store->appendLog($id, 'Profile: host/port discovery');

            $temporaryDirectory = storage_path('app/nmap-runs/'.$id);
            File::ensureDirectoryExists($temporaryDirectory);
            $reportPath = $temporaryDirectory.DIRECTORY_SEPARATOR.'report.xml';

            $arguments = [
                $nmapPath,
                '-oX', $reportPath,
                '--', $host,
            ];

            $this->store->update($id, [
                'progress' => 10,
                'message' => 'Scanning ports…',
            ]);

            $successful = $this->executeNmap($arguments, $timeout, $id);

            if (! is_file($reportPath)) {
                throw new RuntimeException('Nmap did not produce a report. Check that Nmap can run on this server.');
            }

            $report = (string) file_get_contents($reportPath);

            if ($report === '') {
                throw new RuntimeException('Nmap produced an empty report.');
            }

            $counts = $this->analyzeReport($report);

            if (! $successful && $counts['host_count'] === 0) {
                throw new RuntimeException('Nmap did not complete successfully.');
            }

            $this->store->writeReportXml($id, $report);
            $this->store->update($id, [
                'status' => 'completed',
                'progress' => 100,
                'message' => 'Scan complete',
                'report_available' => true,
                'host_count' => $counts['host_count'],
                'port_count' => $counts['port_count'],
                'open_port_count' => $counts['open_port_count'],
                'service_count' => $counts['service_count'],
                'version_count' => $counts['version_count'],
                'dns_count' => $counts['dns_count'],
                'error' => null,
                'finished_at' => now()->toIso8601String(),
            ]);
            $this->store->appendLog(
                $id,
                "Scan complete: {$counts['host_count']} host(s), {$counts['open_port_count']} open port(s).",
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
            'timeout' => max(30, (int) config('scanner.nmap.timeout', 300)),
            'private_targets_allowed' => (bool) config('scanner.zap.allow_private_targets', false),
        ];
    }

    public function resolveExecutable(): ?string
    {
        $configured = config('scanner.nmap.path');
        $candidates = [];

        if (is_string($configured) && trim($configured) !== '') {
            $candidates[] = trim($configured);
        }

        if (PHP_OS_FAMILY === 'Windows') {
            $candidates[] = 'C:\\Program Files (x86)\\Nmap\\nmap.exe';
            $candidates[] = 'C:\\Program Files\\Nmap\\nmap.exe';
        } else {
            $candidates[] = '/usr/bin/nmap';
            $candidates[] = '/usr/local/bin/nmap';
            $candidates[] = '/opt/homebrew/bin/nmap';
        }

        foreach ($candidates as $candidate) {
            if (is_file($candidate)) {
                return realpath($candidate) ?: $candidate;
            }
        }

        $locator = PHP_OS_FAMILY === 'Windows' ? 'where' : 'which';
        $name = PHP_OS_FAMILY === 'Windows' ? 'nmap.exe' : 'nmap';
        $process = new Process([$locator, $name]);
        $process->setTimeout(5);

        try {
            $process->run();
        } catch (Throwable) {
            return null;
        }

        if (! $process->isSuccessful()) {
            return null;
        }

        $first = trim((string) strtok($process->getOutput(), "\r\n"));

        return $first !== '' && is_file($first) ? (realpath($first) ?: $first) : null;
    }

    /**
     * Run Nmap and capture bounded output into the scan log.
     *
     * @param  list<string>  $arguments
     */
    protected function executeNmap(array $arguments, int $timeout, string $id): bool
    {
        $process = new Process($arguments, base_path(), $this->environment());
        $process->setTimeout($timeout);
        $process->setIdleTimeout($timeout);

        $this->store->appendLog($id, 'Starting Nmap: '.$process->getCommandLine());

        try {
            $process->run();
        } finally {
            if ($process->isRunning()) {
                $this->terminate($process);
            }

            $this->captureOutput($id, $process->getOutput(), $process->getErrorOutput());
        }

        return $process->isSuccessful();
    }

    /**
     * @return array{host_count: int, port_count: int, open_port_count: int, service_count: int, version_count: int, dns_count: int}
     */
    private function analyzeReport(string $report): array
    {
        if (strlen($report) > self::MAX_REPORT_BYTES) {
            throw new RuntimeException('Nmap produced a report larger than the allowed limit.');
        }

        if (stripos($report, '<nmaprun') === false) {
            throw new RuntimeException('Nmap did not produce valid Nmap XML.');
        }

        // Nmap emits `<!DOCTYPE nmaprun>` and an XML stylesheet instruction in
        // every report. Only that entity-free declaration is allowed; external
        // DTDs and entity declarations are rejected outright.
        if (stripos($report, '<!ENTITY') !== false) {
            throw new RuntimeException('Nmap produced a malformed XML report.');
        }

        $previous = libxml_use_internal_errors(true);
        $document = new DOMDocument;
        $loaded = $document->loadXML($report, LIBXML_NONET | LIBXML_NOERROR | LIBXML_NOWARNING);
        $errors = libxml_get_errors();
        libxml_clear_errors();
        libxml_use_internal_errors($previous);

        if (! $loaded || $errors !== [] || ! $this->hasSafeDoctype($document) || $document->documentElement?->nodeName !== 'nmaprun') {
            throw new RuntimeException('Nmap produced a malformed XML report.');
        }

        $hosts = $document->getElementsByTagName('host');
        $ports = $document->getElementsByTagName('port');
        $hostnames = $document->getElementsByTagName('hostname');

        $hostCount = $hosts->length;

        $portCount = 0;
        $openPortCount = 0;
        $serviceCount = 0;
        $versionCount = 0;

        foreach ($ports as $port) {
            $portCount++;

            if ($port->getElementsByTagName('state')->item(0)?->getAttribute('state') === 'open') {
                $openPortCount++;
            }

            $service = $port->getElementsByTagName('service')->item(0);

            if ($service === null) {
                continue;
            }

            if (trim($service->getAttribute('name')) !== '') {
                $serviceCount++;
            }

            if (trim($service->getAttribute('version')) !== '') {
                $versionCount++;
            }
        }

        return [
            'host_count' => $hostCount,
            'port_count' => $portCount,
            'open_port_count' => $openPortCount,
            'service_count' => $serviceCount,
            'version_count' => $versionCount,
            'dns_count' => $hostnames->length,
        ];
    }

    /**
     * Accept only Nmap's bare `<!DOCTYPE nmaprun>` declaration.
     */
    private function hasSafeDoctype(DOMDocument $document): bool
    {
        $doctype = $document->doctype;

        if ($doctype === null) {
            return true;
        }

        return strcasecmp($doctype->name, 'nmaprun') === 0
            && trim($doctype->publicId) === ''
            && trim($doctype->systemId) === ''
            && $doctype->entities->length === 0;
    }

    private function hostFromUrl(string $url): string
    {
        $credentials = parse_url($url, PHP_URL_USER);

        if (is_string($credentials) && $credentials !== '') {
            throw new RuntimeException('The scan target must not include credentials.');
        }

        $host = parse_url($url, PHP_URL_HOST);

        if (! is_string($host) || trim($host) === '') {
            throw new RuntimeException('The scan target does not include a host.');
        }

        $host = strtolower(rtrim(trim($host), '.'));

        // IPv6 literals arrive bracketed from parse_url; Nmap accepts the
        // bare address. IPv4 and hostnames are validated below.
        $bareHost = trim($host, '[]');

        if (filter_var($bareHost, FILTER_VALIDATE_IP) !== false) {
            return $bareHost;
        }

        if (preg_match('/^[a-z0-9](?:[a-z0-9.-]*[a-z0-9])?$/', $bareHost) !== 1) {
            throw new RuntimeException('The scan target host is not a valid hostname or IP address.');
        }

        return $bareHost;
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

    private function captureOutput(string $id, string $output, string $errorOutput): void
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

            $this->store->appendLog($id, mb_substr($line, 0, 500));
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

        $output = $process->getOutput().$process->getErrorOutput();

        if (preg_match('/Nmap version ([0-9][^\s]*)/i', $output, $matches) === 1) {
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
        $path = storage_path('app/scans/.nmap.lock');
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
