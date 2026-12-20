<?php

namespace Tests\Feature;

use App\Services\Scanning\SslyzeScanStore;
use Illuminate\Support\Facades\Storage;
use PHPUnit\Framework\Attributes\Test;
use Tests\TestCase;

class SslyzeScanStoreTest extends TestCase
{
    private SslyzeScanStore $store;

    protected function setUp(): void
    {
        parent::setUp();
        Storage::fake('scans');
        config(['scanner.scans.disk' => 'scans', 'scanner.sslyze.max_log_lines' => 25]);
        $this->store = app(SslyzeScanStore::class);
    }

    #[Test]
    public function it_creates_a_pending_scan_job_with_sslyze_defaults(): void
    {
        $job = $this->store->create([
            'url' => 'https://example.com',
            'profile' => 'tls',
            'assessment_id' => 'A-1',
            'target_id' => 'T-1',
            'target_name' => 'Example',
        ]);

        $id = $job['id'];
        $this->assertMatchesRegularExpression('/^[0-9A-HJKMNP-TV-Z]{26}$/', $id);

        $request = $this->store->request($id);
        $this->assertNotNull($request);
        $this->assertSame('https://example.com', $request['url']);
        $this->assertSame('tls', $request['profile']);

        $status = $this->store->status($id);
        $this->assertNotNull($status);
        $this->assertSame('pending', $status['status']);
        $this->assertSame(0, $status['progress']);
        $this->assertSame('Queued', $status['message']);
        $this->assertSame('tls', $status['profile']);
        $this->assertFalse($status['report_available']);
        $this->assertNull($status['error']);
        $this->assertSame([], $status['log']);
        $this->assertNull($status['started_at']);
        $this->assertNull($status['finished_at']);

        $this->assertTrue($this->store->disk()->exists($id.'/request.json'));
        $this->assertTrue($this->store->disk()->exists($id.'/status.json'));
        $this->assertFalse($this->store->disk()->exists($id.'/report.json'));
        $this->assertFalse($this->store->disk()->exists($id.'/report.jsonl'));
        $this->assertFalse($this->store->disk()->exists($id.'/report.xml'));
        $this->assertFalse($this->store->disk()->exists($id.'/sslyze.log'));
    }

    #[Test]
    public function it_updates_status_atomically_and_persists_the_patch(): void
    {
        $id = $this->store->create(['url' => 'https://example.com', 'profile' => 'tls'])['id'];

        $updated = $this->store->update($id, [
            'status' => 'running',
            'progress' => 15,
            'message' => 'Running TLS configuration checks...',
        ]);

        $this->assertSame('running', $updated['status']);
        $this->assertSame(15, $updated['progress']);
        $this->assertSame('Running TLS configuration checks...', $updated['message']);
        $this->assertSame('tls', $updated['profile']);
        $this->assertTrue($updated['updated_at'] >= $updated['created_at']);

        $reloaded = $this->store->status($id);
        $this->assertNotNull($reloaded);
        $this->assertSame('running', $reloaded['status']);
        $this->assertSame(15, $reloaded['progress']);

        // No temporary files are left behind by the atomic rename.
        $files = array_map('basename', $this->store->disk()->files($id));
        sort($files);
        $this->assertSame(['request.json', 'status.json'], $files);
    }

    #[Test]
    public function it_caps_logs_using_sslyze_max_log_lines_and_writes_only_the_sslyze_log(): void
    {
        $id = $this->store->create(['url' => 'https://example.com', 'profile' => 'tls'])['id'];

        for ($i = 0; $i < 40; $i++) {
            $this->store->appendLog($id, "line {$i}");
        }

        $status = $this->store->status($id);
        $this->assertNotNull($status);
        $this->assertCount(25, $status['log']);
        $log = implode("\n", $status['log']);
        $this->assertStringContainsString('line 39', $log);
        $this->assertStringNotContainsString('line 14', $log);

        $logFile = (string) $this->store->disk()->get($id.'/sslyze.log');
        $this->assertStringContainsString('line 0', $logFile);
        $this->assertStringContainsString('line 39', $logFile);

        $this->assertFalse($this->store->disk()->exists($id.'/zap.log'));
        $this->assertFalse($this->store->disk()->exists($id.'/nmap.log'));
        $this->assertFalse($this->store->disk()->exists($id.'/nuclei.log'));
        $this->assertFalse($this->store->disk()->exists($id.'/report.jsonl'));
    }

    #[Test]
    public function it_stores_and_returns_json_reports_verbatim(): void
    {
        $id = $this->store->create(['url' => 'https://example.com', 'profile' => 'tls'])['id'];
        $this->assertNull($this->store->reportJson($id));
        $this->assertFalse($this->store->hasReport($id));

        $report = (string) file_get_contents(base_path('tests/Fixtures/sslyze-report.json'));
        $this->store->writeReportJson($id, $report);

        $this->assertTrue($this->store->hasReport($id));
        $this->assertSame($report, $this->store->reportJson($id));
        $this->assertTrue($this->store->disk()->exists($id.'/report.json'));
        $this->assertFalse($this->store->disk()->exists($id.'/report.jsonl'));
        $this->assertFalse($this->store->disk()->exists($id.'/report.xml'));
        $this->assertFalse($this->store->disk()->exists($id.'/zap.log'));
    }

    #[Test]
    public function it_deletes_only_the_requested_scan_directory(): void
    {
        $first = $this->store->create(['url' => 'https://example.com', 'profile' => 'tls'])['id'];
        $second = $this->store->create(['url' => 'https://example.org', 'profile' => 'tls'])['id'];

        $this->store->delete($first);
        $this->store->delete('../../etc/passwd');

        $this->assertFalse($this->store->disk()->exists($first.'/status.json'));
        $this->assertNull($this->store->status($first));
        $this->assertNotNull($this->store->status($second));
    }

    #[Test]
    public function it_rejects_invalid_ids(): void
    {
        $this->assertNull($this->store->status('not-an-id'));
        $this->assertNull($this->store->status('../../etc/passwd'));
        $this->assertNull($this->store->request('01M97GCHMRRYFG9SNQKH0TDCG'));
        $this->assertNull($this->store->reportJson('../../etc/passwd'));
        $this->assertFalse($this->store->hasReport('not-an-id'));

        $this->store->writeReportJson('../../etc/passwd', '{}');
        $this->store->appendLog('not-an-id', 'ignored');
        $this->store->delete('not-an-id');

        $this->assertFalse($this->store->disk()->exists('etc/passwd'));
    }
}
