<?php

namespace Tests\Feature;

use App\Services\Scanning\NmapScanStore;
use Illuminate\Support\Facades\Storage;
use PHPUnit\Framework\Attributes\Test;
use Tests\TestCase;

class NmapScanStoreTest extends TestCase
{
    private NmapScanStore $store;

    protected function setUp(): void
    {
        parent::setUp();
        Storage::fake('scans');
        config(['scanner.scans.disk' => 'scans', 'scanner.nmap.max_log_lines' => 300]);
        $this->store = app(NmapScanStore::class);
    }

    #[Test]
    public function it_creates_a_pending_scan_job_with_nmap_defaults(): void
    {
        $job = $this->store->create([
            'url' => 'https://example.com',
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
        $this->assertSame(0, $status['host_count']);
        $this->assertSame(0, $status['port_count']);
        $this->assertSame(0, $status['open_port_count']);
        $this->assertSame([], $status['log']);
        $this->assertArrayNotHasKey('alert_count', $status);
    }

    #[Test]
    public function it_updates_status_and_appends_capped_logs_to_nmap_log(): void
    {
        $id = $this->store->create(['url' => 'https://example.com'])['id'];

        $updated = $this->store->update($id, ['status' => 'running', 'progress' => 42, 'message' => 'Scanning ports…']);
        $this->assertSame('running', $updated['status']);
        $this->assertSame(42, $updated['progress']);

        for ($i = 0; $i < 350; $i++) {
            $this->store->appendLog($id, "line {$i}");
        }

        $status = $this->store->status($id);
        $this->assertNotNull($status);
        $this->assertLessThanOrEqual(300, count($status['log']));
        $this->assertStringContainsString('line 349', implode("\n", $status['log']));

        $this->assertTrue($this->store->disk()->exists($id.'/nmap.log'));
        $this->assertFalse($this->store->disk()->exists($id.'/zap.log'));
    }

    #[Test]
    public function it_stores_and_returns_the_xml_report_verbatim(): void
    {
        $id = $this->store->create(['url' => 'https://example.com'])['id'];
        $this->assertNull($this->store->reportXml($id));
        $this->assertFalse($this->store->hasReport($id));

        $report = '<nmaprun><host><address addr="93.184.216.34"/></host></nmaprun>';
        $this->store->writeReportXml($id, $report);

        $this->assertTrue($this->store->hasReport($id));
        $this->assertSame($report, $this->store->reportXml($id));
        $this->assertFalse($this->store->disk()->exists($id.'/report.json'));
    }

    #[Test]
    public function it_rejects_invalid_ids(): void
    {
        $this->assertNull($this->store->status('not-an-id'));
        $this->assertNull($this->store->status('../../etc/passwd'));
        $this->assertNull($this->store->request('01M97GCHMRRYFG9SNQKH0TDCG'));
        $this->assertNull($this->store->reportXml('../../etc/passwd'));
    }
}
