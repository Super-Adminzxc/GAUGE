<?php

namespace Tests\Feature;

use App\Services\Scanning\NucleiScanner;
use Illuminate\Support\Str;
use PHPUnit\Framework\Attributes\Test;
use Tests\TestCase;

class RunNucleiScanTest extends TestCase
{
    #[Test]
    public function it_reports_failure_for_an_invalid_scan_id(): void
    {
        $this->artisan('nuclei:scan', ['id' => 'not-a-scan-id'])->assertFailed();
    }

    #[Test]
    public function it_runs_the_nuclei_runner_for_a_valid_id(): void
    {
        $id = (string) Str::ulid();

        $scanner = $this->mock(NucleiScanner::class);
        $scanner->shouldReceive('run')->once()->with($id)->andReturn(true);

        $this->artisan('nuclei:scan', ['id' => $id])->assertSuccessful();
    }

    #[Test]
    public function it_reports_failure_when_the_scan_runner_fails(): void
    {
        $id = (string) Str::ulid();

        $scanner = $this->mock(NucleiScanner::class);
        $scanner->shouldReceive('run')->once()->with($id)->andReturn(false);

        $this->artisan('nuclei:scan', ['id' => $id])->assertFailed();
    }
}
