<?php

namespace Tests\Feature;

use App\Services\Scanning\NucleiScanDispatcher;
use Illuminate\Support\Facades\Artisan;
use Illuminate\Support\Str;
use PHPUnit\Framework\Attributes\Test;
use RuntimeException;
use Tests\TestCase;

class NucleiScanDispatcherTest extends TestCase
{
    #[Test]
    public function sync_dispatch_runs_the_nuclei_scan_command_with_the_job_id(): void
    {
        config(['scanner.dispatch' => 'sync']);
        $id = (string) Str::ulid();

        Artisan::shouldReceive('call')->once()->with('nuclei:scan', ['id' => $id])->andReturn(0);

        app(NucleiScanDispatcher::class)->dispatch($id);
    }

    #[Test]
    public function background_dispatch_prepares_the_worker_temp_directory(): void
    {
        config(['scanner.dispatch' => 'background']);
        $id = (string) Str::ulid();

        app(NucleiScanDispatcher::class)->dispatch($id);

        $this->assertDirectoryExists(storage_path('app/tmp'));
    }

    #[Test]
    public function unknown_dispatch_mode_fails_clearly(): void
    {
        config(['scanner.dispatch' => 'unknown-mode']);
        $id = (string) Str::ulid();

        $this->expectException(RuntimeException::class);
        $this->expectExceptionMessage('Unsupported scan dispatch mode');

        app(NucleiScanDispatcher::class)->dispatch($id);
    }
}
