<?php

namespace App\Services\Scanning;

use Illuminate\Support\Facades\Artisan;
use Illuminate\Support\Facades\File;
use RuntimeException;
use Symfony\Component\Process\Process;

/**
 * Starts a scan worker without making the browser wait for OWASP ZAP.
 *
 * The default `background` mode launches `php artisan zap:scan {id}` as a
 * detached process. `sync` is intended for tests or a queue-backed runner.
 */
class ScanDispatcher
{
    public function dispatch(string $id): void
    {
        if (config('scanner.dispatch') === 'sync') {
            Artisan::call('zap:scan', ['id' => $id]);

            return;
        }

        $parts = [PHP_BINARY, base_path('artisan'), 'zap:scan', $id];

        if (PHP_OS_FAMILY === 'Windows') {
            $command = 'start "" /B '.implode(' ', array_map($this->quote(...), $parts)).' > NUL 2>&1';
        } else {
            $command = implode(' ', array_map('escapeshellarg', $parts)).' > /dev/null 2>&1 &';
        }

        $tempDirectory = storage_path('app/tmp');
        File::ensureDirectoryExists($tempDirectory);

        // `php artisan serve` + Symfony filter inherited vars; pass ours explicitly
        // (SystemRoot / PATH / COMSPEC / Java etc. are required by child processes).
        $environment = $this->mergeEnvironment(getenv(), [
            'TMP' => $tempDirectory,
            'TEMP' => $tempDirectory,
            'TMPDIR' => $tempDirectory,
        ]);

        $process = Process::fromShellCommandline($command, base_path(), $environment);
        $process->disableOutput();

        try {
            $process->start();
        } catch (\Throwable $exception) {
            throw new RuntimeException('Could not start the ZAP scan worker: '.$exception->getMessage(), 0, $exception);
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
