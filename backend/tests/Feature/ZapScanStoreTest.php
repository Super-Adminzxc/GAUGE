<?php

namespace Tests\Feature;

use App\Services\Scanning\ScanStore;
use Illuminate\Support\Facades\Storage;
use PHPUnit\Framework\Attributes\Test;
use Tests\TestCase;

class ZapScanStoreTest extends TestCase
{
    private ScanStore $store;

    protected function setUp(): void
    {
        parent::setUp();
        Storage::fake('scans');
        config(['scanner.scans.disk' => 'scans']);
        $this->store = app(ScanStore::class);
    }

    #[Test]
    public function it_creates_a_pending_scan_job_with_request_and_status_files(): void
    {
        $job = $this->store->create([
            'url' => 'https://example.com',
            'profile' => 'baseline',
            'assessment_id' => 'A-1',
            'target_id' => 'T-1',
            'target_name' => 'Example',
        ]);

        $id = $job['id'];
        $this->assertMatchesRegularExpression('/^[0-9A-HJKMNP-TV-Z]{26}$/', $id);

        $request = $this->store->request($id);
        $this->assertNotNull($request);
        $this->assertSame('https://example.com', $request['url']);
        $this->assertSame('A-1', $request['assessment_id']);

        $status = $this->store->status($id);
        $this->assertNotNull($status);
        $this->assertSame('pending', $status['status']);
        $this->assertSame(0, $status['progress']);
        $this->assertFalse($status['report_available']);
        $this->assertSame([], $status['log']);
    }

    #[Test]
    public function it_updates_status_and_appends_capped_logs(): void
    {
        $id = $this->store->create(['url' => 'https://example.com'])['id'];

        $updated = $this->store->update($id, ['status' => 'running', 'progress' => 42, 'message' => 'Spidering…']);
        $this->assertSame('running', $updated['status']);
        $this->assertSame(42, $updated['progress']);

        for ($i = 0; $i < 350; $i++) {
            $this->store->appendLog($id, "line {$i}");
        }

        $status = $this->store->status($id);
        $this->assertNotNull($status);
        $this->assertLessThanOrEqual(300, count($status['log']));
        $this->assertStringContainsString('line 349', implode("\n", $status['log']));
        $this->assertStringNotContainsString('line 0 ', implode("\n", $status['log']));
    }

    #[Test]
    public function it_stores_and_returns_the_report(): void
    {
        $id = $this->store->create(['url' => 'https://example.com'])['id'];
        $this->assertNull($this->store->report($id));
        $this->assertFalse($this->store->hasReport($id));

        $report = '{"@programName":"ZAP","site":[]}';
        $this->store->writeReport($id, $report);

        $this->assertTrue($this->store->hasReport($id));
        $this->assertSame($report, $this->store->report($id));
    }

    #[Test]
    public function it_returns_null_and_rejects_invalid_ids(): void
    {
        $this->assertNull($this->store->status('not-an-id'));
        $this->assertNull($this->store->status('../../etc/passwd'));
        $this->assertNull($this->store->request('01M97GCHMRRYFG9SNQKH0TDCG'));
        $this->assertNull($this->store->report('../../etc/passwd'));
    }
}
