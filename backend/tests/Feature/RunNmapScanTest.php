<?php

namespace Tests\Feature;

use App\Services\Scanning\NmapScanner;
use Illuminate\Support\Str;
use PHPUnit\Framework\Attributes\Test;
use Tests\TestCase;

class RunNmapScanTest extends TestCase
{
    #[Test]
    public function it_reports_failure_for_an_invalid_scan_id(): void
    {
        $this->artisan('nmap:scan', ['id' => 'not-a-scan-id'])->assertFailed();
    }

    #[Test]
    public function it_runs_the_nmap_runner_for_a_valid_id(): void
    {
        $id = (string) Str::ulid();

        $scanner = $this->mock(NmapScanner::class);
        $scanner->shouldReceive('run')->once()->with($id)->andReturn(true);

        $this->artisan('nmap:scan', ['id' => $id])->assertSuccessful();
    }

    #[Test]
    public function it_reports_failure_when_the_scan_runner_fails(): void
    {
        $id = (string) Str::ulid();

        $scanner = $this->mock(NmapScanner::class);
        $scanner->shouldReceive('run')->once()->with($id)->andReturn(false);

        $this->artisan('nmap:scan', ['id' => $id])->assertFailed();
    }
}
