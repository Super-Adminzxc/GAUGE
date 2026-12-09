<?php

namespace Tests\Feature;

use App\Services\Scanning\NmapScanDispatcher;
use Illuminate\Support\Facades\Artisan;
use Illuminate\Support\Str;
use PHPUnit\Framework\Attributes\Test;
use Tests\TestCase;

class NmapScanDispatcherTest extends TestCase
{
    #[Test]
    public function sync_dispatch_runs_the_nmap_scan_command_with_the_job_id(): void
    {
        config(['scanner.dispatch' => 'sync']);
        $id = (string) Str::ulid();

        Artisan::shouldReceive('call')->once()->with('nmap:scan', ['id' => $id])->andReturn(0);

        app(NmapScanDispatcher::class)->dispatch($id);
    }

    #[Test]
    public function background_dispatch_prepares_the_worker_temp_directory(): void
    {
        config(['scanner.dispatch' => 'background']);
        $id = (string) Str::ulid();

        app(NmapScanDispatcher::class)->dispatch($id);

        $this->assertDirectoryExists(storage_path('app/tmp'));
    }
}
