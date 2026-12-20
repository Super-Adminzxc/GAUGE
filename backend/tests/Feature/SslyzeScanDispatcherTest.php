<?php

namespace Tests\Feature;

use App\Services\Scanning\SslyzeScanDispatcher;
use Illuminate\Support\Facades\Artisan;
use Illuminate\Support\Str;
use PHPUnit\Framework\Attributes\Test;
use RuntimeException;
use Tests\TestCase;

class SslyzeScanDispatcherTest extends TestCase
{
    #[Test]
    public function sync_dispatch_runs_the_sslyze_scan_command_with_the_job_id(): void
    {
        config(['scanner.dispatch' => 'sync']);
        $id = (string) Str::ulid();

        Artisan::shouldReceive('call')->once()->with('sslyze:scan', ['id' => $id])->andReturn(0);

        app(SslyzeScanDispatcher::class)->dispatch($id);
    }

    #[Test]
    public function background_dispatch_prepares_the_worker_temp_directory(): void
    {
        config(['scanner.dispatch' => 'background']);
        $id = (string) Str::ulid();

        app(SslyzeScanDispatcher::class)->dispatch($id);

        $this->assertDirectoryExists(storage_path('app/tmp'));
    }

    #[Test]
    public function unknown_dispatch_mode_fails_clearly(): void
    {
        config(['scanner.dispatch' => 'unknown-mode']);
        $id = (string) Str::ulid();

        $this->expectException(RuntimeException::class);
        $this->expectExceptionMessage('Unsupported scan dispatch mode');

        app(SslyzeScanDispatcher::class)->dispatch($id);
    }

    #[Test]
    public function invalid_scan_ids_are_rejected(): void
    {
        config(['scanner.dispatch' => 'sync']);

        Artisan::shouldReceive('call')->never();

        $this->expectException(RuntimeException::class);
        $this->expectExceptionMessage('Invalid SSLyze scan id.');

        app(SslyzeScanDispatcher::class)->dispatch('not-a-scan-id');
    }
}
