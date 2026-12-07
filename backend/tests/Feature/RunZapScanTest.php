<?php

namespace Tests\Feature;

use App\Services\Scanning\ZapScanner;
use Illuminate\Support\Str;
use PHPUnit\Framework\Attributes\Test;
use Tests\TestCase;

class RunZapScanTest extends TestCase
{
    #[Test]
    public function it_reports_failure_for_an_invalid_scan_id(): void
    {
        $this->artisan('zap:scan', ['id' => 'not-a-scan-id'])->assertFailed();
    }

    #[Test]
    public function it_runs_a_fake_zap_scan_runner_for_a_valid_id(): void
    {
        $id = (string) Str::ulid();

        $scanner = $this->mock(ZapScanner::class); // fake/stub ZAP runner
        $scanner->shouldReceive('run')->once()->with($id)->andReturn(true);

        $this->artisan('zap:scan', ['id' => $id])->assertSuccessful();
    }

    #[Test]
    public function it_reports_failure_when_the_scan_runner_fails(): void
    {
        $id = (string) Str::ulid();

        $scanner = $this->mock(ZapScanner::class);
        $scanner->shouldReceive('run')->once()->with($id)->andReturn(false);

        $this->artisan('zap:scan', ['id' => $id])->assertFailed();
    }
}
