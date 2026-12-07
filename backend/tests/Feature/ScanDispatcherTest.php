<?php

namespace Tests\Feature;

use App\Services\Scanning\ScanDispatcher;
use Illuminate\Support\Facades\Artisan;
use Illuminate\Support\Str;
use PHPUnit\Framework\Attributes\Test;
use Tests\TestCase;

class ScanDispatcherTest extends TestCase
{
    #[Test]
    public function sync_dispatch_runs_the_zap_scan_command_with_the_job_id(): void
    {
        config(['scanner.dispatch' => 'sync']);
        $id = (string) Str::ulid();

        // Fake runner: swap Artisan::call instead of starting a real ZAP process.
        Artisan::shouldReceive('call')->once()->with('zap:scan', ['id' => $id])->andReturn(0);

        app(ScanDispatcher::class)->dispatch($id);
    }

    #[Test]
    public function background_dispatch_prepares_the_worker_temp_directory(): void
    {
        config(['scanner.dispatch' => 'background']);
        $id = (string) Str::ulid();

        // Unknown scan id: the spawned worker would no-op. We assert the shared
        // temp directory our dispatcher guarantees for Symfony process pipes.
        app(ScanDispatcher::class)->dispatch($id);

        $this->assertDirectoryExists(storage_path('app/tmp'));
    }
}
