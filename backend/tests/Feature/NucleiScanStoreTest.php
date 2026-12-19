<?php

namespace Tests\Feature;

use App\Services\Scanning\NucleiScanStore;
use Illuminate\Support\Facades\Storage;
use PHPUnit\Framework\Attributes\Test;
use Tests\TestCase;

class NucleiScanStoreTest extends TestCase
{
    private NucleiScanStore $store;

    protected function setUp(): void
    {
        parent::setUp();
        Storage::fake('scans');
        config(['scanner.scans.disk' => 'scans', 'scanner.nuclei.max_log_lines' => 25]);
        $this->store = app(NucleiScanStore::class);
    }

    #[Test]
    public function it_creates_a_pending_scan_job_with_nuclei_defaults(): void
    {
        $job = $this->store->create([
            'url' => 'https://example.com',
            'profile' => 'safe',
            'assessment_id' => 'A-1',
            'target_id' => 'T-1',
            'target_name' => 'Example',
        ]);

        $id = $job['id'];
        $this->assertMatchesRegularExpression('/^[0-9A-HJKMNP-TV-Z]{26}$/', $id);

        $request = $this->store->request($id);
        $this->assertNotNull($request);
        $this->assertSame('https://example.com', $request['url']);
        $this->assertSame('safe', $request['profile']);

        $status = $this->store->status($id);
        $this->assertNotNull($status);
        $this->assertSame('pending', $status['status']);
        $this->assertSame(0, $status['progress']);
        $this->assertFalse($status['report_available']);
        $this->assertSame(0, $status['result_count']);
        $this->assertSame(0, $status['critical_count']);
        $this->assertSame(0, $status['high_count']);
        $this->assertSame(0, $status['medium_count']);
        $this->assertSame(0, $status['low_count']);
        $this->assertSame(0, $status['info_count']);
        $this->assertSame([], $status['log']);
        $this->assertArrayNotHasKey('alert_count', $status);
        $this->assertArrayNotHasKey('host_count', $status);
    }

    #[Test]
    public function it_caps_logs_using_nuclei_max_log_lines_and_writes_only_nuclei_log(): void
    {
        $id = $this->store->create(['url' => 'https://example.com', 'profile' => 'safe'])['id'];

        $updated = $this->store->update($id, ['status' => 'running', 'progress' => 15, 'message' => 'Running safe Nuclei templates...']);
        $this->assertSame('running', $updated['status']);
        $this->assertSame(15, $updated['progress']);

        for ($i = 0; $i < 40; $i++) {
            $this->store->appendLog($id, "line {$i}");
        }

        $status = $this->store->status($id);
        $this->assertNotNull($status);
        $this->assertCount(25, $status['log']);
        $this->assertStringContainsString('line 39', implode("\n", $status['log']));

        $this->assertTrue($this->store->disk()->exists($id.'/nuclei.log'));
        $this->assertFalse($this->store->disk()->exists($id.'/zap.log'));
        $this->assertFalse($this->store->disk()->exists($id.'/nmap.log'));
        $this->assertFalse($this->store->disk()->exists($id.'/burp.log'));
    }

    #[Test]
    public function it_stores_and_returns_jsonl_reports_verbatim_including_empty_reports(): void
    {
        $id = $this->store->create(['url' => 'https://example.com', 'profile' => 'safe'])['id'];
        $this->assertNull($this->store->reportJsonl($id));
        $this->assertFalse($this->store->hasReport($id));

        $report = "{\"template-id\":\"tech-detect\",\"info\":{\"name\":\"Nginx\",\"severity\":\"info\"},\"matched-at\":\"https://example.com\"}\n";
        $this->store->writeReportJsonl($id, $report);

        $this->assertTrue($this->store->hasReport($id));
        $this->assertSame($report, $this->store->reportJsonl($id));
        $this->assertFalse($this->store->disk()->exists($id.'/report.json'));
        $this->assertFalse($this->store->disk()->exists($id.'/report.xml'));

        $emptyId = $this->store->create(['url' => 'https://example.com', 'profile' => 'safe'])['id'];
        $this->store->writeReportJsonl($emptyId, '');
        $this->assertTrue($this->store->hasReport($emptyId));
        $this->assertSame('', $this->store->reportJsonl($emptyId));
    }

    #[Test]
    public function it_rejects_invalid_ids(): void
    {
        $this->assertNull($this->store->status('not-an-id'));
        $this->assertNull($this->store->status('../../etc/passwd'));
        $this->assertNull($this->store->request('01M97GCHMRRYFG9SNQKH0TDCG'));
        $this->assertNull($this->store->reportJsonl('../../etc/passwd'));
    }
}
