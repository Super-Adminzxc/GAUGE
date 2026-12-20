<?php

namespace App\Services\Scanning;

use Illuminate\Support\Facades\Artisan;
use Illuminate\Support\Facades\File;
use RuntimeException;
use Symfony\Component\Process\Process;
use Throwable;

/**
 * Starts an SSLyze worker without making the browser wait for the scan.
 *
 * The default `background` mode launches `php artisan sslyze:scan {id}` as a
 * detached process. `sync` is intended for tests or a queue-backed runner.
 */
class SslyzeScanDispatcher
{
    public function dispatch(string $id): void
    {
        if (preg_match('/^[0-9A-HJKMNP-TV-Z]{26}$/', $id) !== 1) {
            throw new RuntimeException('Invalid SSLyze scan id.');
        }

        $mode = (string) config('scanner.dispatch', 'background');

        if ($mode === 'sync') {
            Artisan::call('sslyze:scan', ['id' => $id]);

            return;
        }

        if ($mode !== 'background') {
            throw new RuntimeException("Unsupported scan dispatch mode: {$mode}.");
        }

        $parts = [PHP_BINARY, base_path('artisan'), 'sslyze:scan', $id];

        if (PHP_OS_FAMILY === 'Windows') {
            $command = 'start "" /B '.implode(' ', array_map($this->quote(...), $parts)).' > NUL 2>&1';
        } else {
            $command = implode(' ', array_map('escapeshellarg', $parts)).' > /dev/null 2>&1 &';
        }

        $tempDirectory = storage_path('app/tmp');
        File::ensureDirectoryExists($tempDirectory);

        // `php artisan serve` + Symfony filter inherited vars; pass ours explicitly.
        $environment = $this->mergeEnvironment(getenv(), [
            'TMP' => $tempDirectory,
            'TEMP' => $tempDirectory,
            'TMPDIR' => $tempDirectory,
        ]);

        $process = Process::fromShellCommandline($command, base_path(), $environment);
        $process->disableOutput();

        try {
            $process->start();
        } catch (Throwable $exception) {
            throw new RuntimeException('Could not start the SSLyze scan worker: '.$exception->getMessage(), 0, $exception);
        }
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

    private function quote(string $value): string
    {
        return '"'.str_replace('"', '""', $value).'"';
    }
}
