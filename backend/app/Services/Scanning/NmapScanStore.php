<?php

namespace App\Services\Scanning;

use Illuminate\Contracts\Filesystem\Filesystem;
use Illuminate\Support\Facades\Storage;
use Illuminate\Support\Str;
use RuntimeException;

/**
 * File-backed Nmap scan jobs.
 *
 * Kept separate from ScanStore so Nmap never touches ZAP's report.json or
 * zap.log. Nmap raw output is XML written to report.xml.
 *
 * @phpstan-type NmapScanStatus array{
 *     id: string,
 *     status: string,
 *     progress: int,
 *     message: string,
 *     workspace_id: string|null,
 *     url: string,
 *     assessment_id: string|null,
 *     target_id: string|null,
 *     target_name: string|null,
 *     report_available: bool,
 *     host_count: int,
 *     port_count: int,
 *     open_port_count: int,
 *     service_count: int,
 *     version_count: int,
 *     dns_count: int,
 *     error: string|null,
 *     log: list<string>,
 *     created_at: string,
 *     updated_at: string,
 *     started_at: string|null,
 *     finished_at: string|null,
 * }
 */
class NmapScanStore
{
    /**
     * @param  array<string, mixed>  $request
     * @return array{id: string, status: array<string, mixed>}
     */
    public function create(array $request): array
    {
        $id = (string) Str::ulid();
        $now = now()->toIso8601String();

        $status = [
            'id' => $id,
            'status' => 'pending',
            'progress' => 0,
            'message' => 'Queued',
            'workspace_id' => $request['workspace_id'] ?? null,
            'url' => $request['url'] ?? '',
            'assessment_id' => $request['assessment_id'] ?? null,
            'target_id' => $request['target_id'] ?? null,
            'target_name' => $request['target_name'] ?? null,
            'report_available' => false,
            'host_count' => 0,
            'port_count' => 0,
            'open_port_count' => 0,
            'service_count' => 0,
            'version_count' => 0,
            'dns_count' => 0,
            'error' => null,
            'log' => [],
            'created_at' => $now,
            'updated_at' => $now,
            'started_at' => null,
            'finished_at' => null,
        ];

        $this->writeJson($id, 'request.json', $request);
        $this->writeJson($id, 'status.json', $status);

        return ['id' => $id, 'status' => $status];
    }

    /**
     * @return array<string, mixed>|null
     */
    public function request(string $id): ?array
    {
        return $this->readJson($id, 'request.json');
    }

    /**
     * @return array<string, mixed>|null
     */
    public function status(string $id): ?array
    {
        return $this->readJson($id, 'status.json');
    }

    /**
     * @param  array<string, mixed>  $patch
     * @return array<string, mixed>
     */
    public function update(string $id, array $patch): array
    {
        if (! $this->isValidId($id)) {
            throw new RuntimeException("Scan {$id} was not found.");
        }

        $status = $this->status($id);

        if ($status === null) {
            throw new RuntimeException("Scan {$id} was not found.");
        }

        $status = array_merge($status, $patch, ['updated_at' => now()->toIso8601String()]);

        if (! is_array($status['log'] ?? null)) {
            $status['log'] = [];
        }

        $status['log'] = $this->limitLog($status['log']);

        $this->writeJson($id, 'status.json', $status);

        return $status;
    }

    public function appendLog(string $id, string $line): void
    {
        $line = trim($line);

        if ($line === '' || ! $this->isValidId($id)) {
            return;
        }

        $status = $this->status($id);

        if ($status === null) {
            return;
        }

        $log = is_array($status['log'] ?? null) ? $status['log'] : [];
        $log[] = '['.now()->format('H:i:s').'] '.$line;

        $this->update($id, ['log' => $this->limitLog($log)]);
        $this->disk()->append(
            $this->path($id, 'nmap.log'),
            '['.now()->toIso8601String().'] '.$line.PHP_EOL,
        );
    }

    public function writeReportXml(string $id, string $report): void
    {
        if (! $this->isValidId($id)) {
            return;
        }

        $this->disk()->put($this->path($id, 'report.xml'), $report);
    }

    public function reportXml(string $id): ?string
    {
        if (! $this->isValidId($id)) {
            return null;
        }

        $path = $this->path($id, 'report.xml');

        return $this->disk()->exists($path) ? $this->disk()->get($path) : null;
    }

    public function hasReport(string $id): bool
    {
        return $this->isValidId($id) && $this->disk()->exists($this->path($id, 'report.xml'));
    }

    public function delete(string $id): void
    {
        if (! $this->isValidId($id)) {
            return;
        }

        $this->disk()->deleteDirectory($id);
    }

    public function disk(): Filesystem
    {
        return Storage::disk((string) config('scanner.scans.disk', 'scans'));
    }

    /**
     * @param  list<string>  $log
     * @return list<string>
     */
    private function limitLog(array $log): array
    {
        $max = max(10, (int) config('scanner.nmap.max_log_lines', 300));

        return array_values(array_slice($log, -$max));
    }

    private function path(string $id, string $file): string
    {
        return $id.'/'.$file;
    }

    /**
     * @param  array<string, mixed>  $data
     */
    private function writeJson(string $id, string $file, array $data): void
    {
        $contents = json_encode($data, JSON_PRETTY_PRINT | JSON_UNESCAPED_SLASHES | JSON_UNESCAPED_UNICODE) ?: '{}';
        $relativePath = $this->path($id, $file);
        $absolutePath = $this->disk()->path($relativePath);
        $directory = dirname($absolutePath);

        if (! is_dir($directory)) {
            @mkdir($directory, 0777, true);
        }

        // Atomic write: a concurrent reader must never see a truncated file.
        $temporary = tempnam($directory, '.tmp_');

        if ($temporary === false) {
            $this->disk()->put($relativePath, $contents);

            return;
        }

        file_put_contents($temporary, $contents, LOCK_EX);
        rename($temporary, $absolutePath);
    }

    /**
     * @return array<string, mixed>|null
     */
    private function readJson(string $id, string $file): ?array
    {
        if (! $this->isValidId($id)) {
            return null;
        }

        $path = $this->path($id, $file);

        if (! $this->disk()->exists($path)) {
            return null;
        }

        $data = json_decode($this->disk()->get($path), true);

        return is_array($data) ? $data : null;
    }

    private function isValidId(string $id): bool
    {
        return preg_match('/^[0-9A-HJKMNP-TV-Z]{26}$/', $id) === 1;
    }
}
