<?php

namespace Tests\Feature;

use App\Services\Scanning\NucleiScanner;
use App\Services\Scanning\NucleiScanStore;
use Illuminate\Support\Facades\Storage;
use PHPUnit\Framework\Attributes\Test;
use Symfony\Component\Process\Exception\ProcessTimedOutException;
use Symfony\Component\Process\Process;
use Tests\TestCase;

class NucleiScannerTest extends TestCase
{
    private NucleiScanStore $store;

    protected function setUp(): void
    {
        parent::setUp();
        Storage::fake('scans');
        config([
            'scanner.scans.disk' => 'scans',
            'scanner.nuclei.path' => __FILE__,
            'scanner.nuclei.timeout' => 60,
            'scanner.nuclei.max_log_lines' => 300,
            'scanner.nuclei.max_report_bytes' => 10 * 1024 * 1024,
            'scanner.nuclei.max_results' => 5000,
            'scanner.nuclei.templates' => null,
            'scanner.nuclei.tags' => 'cve,exposure,misconfig,tech',
        ]);
        $this->store = app(NucleiScanStore::class);
    }

    #[Test]
    public function it_builds_the_exact_safe_argv_and_counts_results_and_severities(): void
    {
        $fixture = implode("\n", [
            json_encode(['template-id' => 't-crit', 'info' => ['name' => 'Crit', 'severity' => 'critical'], 'matched-at' => 'https://example.com/a']),
            json_encode(['template-id' => 't-high', 'info' => ['name' => 'High', 'severity' => 'HIGH'], 'matched-at' => 'https://example.com/b']),
            json_encode(['template-id' => 't-med', 'info' => ['name' => 'Med', 'severity' => 'medium'], 'host' => 'https://example.com']),
            json_encode(['template-id' => 't-low', 'info' => ['name' => 'Low', 'severity' => 'low'], 'matched-at' => 'https://example.com/c']),
            json_encode(['template-id' => 't-info', 'info' => ['name' => 'Info', 'severity' => 'info'], 'matched-at' => 'https://example.com/d']),
            json_encode(['template-id' => 't-unk', 'info' => ['name' => 'Unknown', 'severity' => 'unknown'], 'matched-at' => 'https://example.com/e']),
        ])."\n";

        $scanner = $this->fakeScanner($fixture);
        $id = $this->job('https://example.com');

        $this->assertTrue($scanner->run($id));

        $reportPath = storage_path('app/nuclei-runs/'.$id).DIRECTORY_SEPARATOR.'report.jsonl';

        $this->assertSame([
            realpath(__FILE__),
            '-u', 'https://example.com',
            '-jsonl',
            '-o', $reportPath,
            '-silent',
            '-no-color',
            '-disable-update-check',
            '-no-interactsh',
            '-disable-redirects',
            '-tags', 'cve,exposure,misconfig,tech',
            '-severity', 'info,low,medium,high,critical',
            '-timeout', '10',
            '-retries', '1',
            '-rate-limit', '50',
        ], $scanner->captured);

        foreach (['-dast', '-fuzz', '-headless', '-code', '-file', '-t', '-w', '-l', '-H', '-proxy', '-config', '-resume'] as $forbiddenFlag) {
            $this->assertNotContains($forbiddenFlag, $scanner->captured);
        }

        $status = $this->store->status($id);
        $this->assertNotNull($status);
        $this->assertSame('completed', $status['status']);
        $this->assertSame(100, $status['progress']);
        $this->assertTrue($status['report_available']);
        $this->assertSame(6, $status['result_count']);
        $this->assertSame(1, $status['critical_count']);
        $this->assertSame(1, $status['high_count']);
        $this->assertSame(1, $status['medium_count']);
        $this->assertSame(1, $status['low_count']);
        $this->assertSame(2, $status['info_count']);
        $this->assertSame($fixture, $this->store->reportJsonl($id));
        $this->assertTrue($this->store->disk()->exists($id.'/nuclei.log'));
        $this->assertDirectoryDoesNotExist(storage_path('app/nuclei-runs/'.$id));
    }

    #[Test]
    public function it_accepts_an_empty_or_missing_report_file_as_zero_result_completion(): void
    {
        $scanner = $this->fakeScanner(null);
        $id = $this->job('https://example.com');

        $this->assertTrue($scanner->run($id));

        $status = $this->store->status($id);
        $this->assertNotNull($status);
        $this->assertSame('completed', $status['status']);
        $this->assertTrue($status['report_available']);
        $this->assertSame(0, $status['result_count']);
        $this->assertSame('', $this->store->reportJsonl($id));

        $emptyScanner = $this->fakeScanner("  \n\r\n");
        $emptyId = $this->job('https://example.com');

        $this->assertTrue($emptyScanner->run($emptyId));
        $this->assertSame(0, $this->store->status($emptyId)['result_count']);
        $this->assertTrue($this->store->status($emptyId)['report_available']);
    }

    #[Test]
    public function it_rejects_urls_with_credentials_invalid_hosts_spaces_metacharacters_or_leading_hyphen(): void
    {
        $badUrls = [
            'https://user:pass@example.com',
            'https://user@example.com/login',
            'https://example.com;whoami',
            'https://example.com|id',
            'https://example.com/path with spaces',
            '-u',
            'https://bad_host!.example.com',
            'ftp://example.com',
        ];

        foreach ($badUrls as $badUrl) {
            $scanner = $this->fakeScanner('');
            $id = $this->job($badUrl);

            $this->assertFalse($scanner->run($id), "Expected rejection for {$badUrl}");
            $this->assertSame([], $scanner->captured, "Process must not run for {$badUrl}");

            $status = $this->store->status($id);
            $this->assertNotNull($status);
            $this->assertSame('failed', $status['status']);
            $this->assertFalse($status['report_available']);
            $this->assertNull($this->store->reportJsonl($id));
        }
    }

    #[Test]
    public function it_fails_on_malformed_jsonl_json_arrays_non_objects_missing_fields_and_limits(): void
    {
        $invalidReports = [
            'malformed' => "{not json}\n",
            'json-array' => '[{"template-id":"t1","info":{"name":"A","severity":"low"},"matched-at":"https://example.com"}]',
            'non-object' => "\"just a string\"\n",
            'missing-template-id' => '{"info":{"name":"A","severity":"low"},"matched-at":"https://example.com"}',
            'missing-info-name' => '{"template-id":"t1","info":{"severity":"low"},"matched-at":"https://example.com"}',
            'missing-info-severity' => '{"template-id":"t1","info":{"name":"A"},"matched-at":"https://example.com"}',
            'missing-location' => '{"template-id":"t1","info":{"name":"A","severity":"low"}}',
        ];

        foreach ($invalidReports as $label => $badReport) {
            $scanner = $this->fakeScanner($badReport);
            $id = $this->job('https://example.com');

            $this->assertFalse($scanner->run($id), "Expected failure for {$label}");

            $status = $this->store->status($id);
            $this->assertNotNull($status);
            $this->assertSame('failed', $status['status']);
            $this->assertFalse($status['report_available']);
            $this->assertNull($this->store->reportJsonl($id));
        }

        // Oversized report
        config(['scanner.nuclei.max_report_bytes' => 50]);
        $line = json_encode(['template-id' => 't1', 'info' => ['name' => 'A long title', 'severity' => 'low'], 'matched-at' => 'https://example.com']);
        $oversizedScanner = $this->fakeScanner((string) $line);
        $oversizedId = $this->job('https://example.com');
        $this->assertFalse($oversizedScanner->run($oversizedId));
        $this->assertSame('failed', $this->store->status($oversizedId)['status']);
        $this->assertFalse($this->store->status($oversizedId)['report_available']);

        // Too many results
        config(['scanner.nuclei.max_report_bytes' => 10 * 1024 * 1024, 'scanner.nuclei.max_results' => 2]);
        $manyLines = implode("\n", [
            json_encode(['template-id' => 't1', 'info' => ['name' => 'A', 'severity' => 'low'], 'matched-at' => 'https://example.com/1']),
            json_encode(['template-id' => 't2', 'info' => ['name' => 'B', 'severity' => 'low'], 'matched-at' => 'https://example.com/2']),
            json_encode(['template-id' => 't3', 'info' => ['name' => 'C', 'severity' => 'low'], 'matched-at' => 'https://example.com/3']),
        ]);
        $manyScanner = $this->fakeScanner($manyLines);
        $manyId = $this->job('https://example.com');
        $this->assertFalse($manyScanner->run($manyId));
        $this->assertSame('failed', $this->store->status($manyId)['status']);
        $this->assertFalse($this->store->status($manyId)['report_available']);
    }

    #[Test]
    public function it_fails_on_nonzero_exit_even_with_a_valid_report(): void
    {
        $validLine = json_encode(['template-id' => 't1', 'info' => ['name' => 'A', 'severity' => 'low'], 'matched-at' => 'https://example.com']);
        $scanner = $this->fakeScanner((string) $validLine, false);
        $id = $this->job('https://example.com');

        $this->assertFalse($scanner->run($id));

        $status = $this->store->status($id);
        $this->assertNotNull($status);
        $this->assertSame('failed', $status['status']);
        $this->assertFalse($status['report_available']);
        $this->assertNull($this->store->reportJsonl($id));
        $this->assertDirectoryDoesNotExist(storage_path('app/nuclei-runs/'.$id));
    }

    #[Test]
    public function it_fails_and_cleans_up_on_timeout(): void
    {
        $scanner = new class($this->store) extends NucleiScanner
        {
            protected function executeNuclei(array $arguments, int $timeout, string $id, string $rawUrl, string $sanitizedUrl): bool
            {
                $outputIndex = array_search('-o', $arguments, true);
                if (is_int($outputIndex) && isset($arguments[$outputIndex + 1])) {
                    file_put_contents($arguments[$outputIndex + 1], '{"template-id":"partial"');
                }

                throw new ProcessTimedOutException(new Process(['nuclei']), ProcessTimedOutException::TYPE_GENERAL);
            }
        };

        $id = $this->job('https://example.com');

        $this->assertFalse($scanner->run($id));

        $status = $this->store->status($id);
        $this->assertNotNull($status);
        $this->assertSame('failed', $status['status']);
        $this->assertSame(100, $status['progress']);
        $this->assertFalse($status['report_available']);
        $this->assertNull($this->store->reportJsonl($id));
        $this->assertStringContainsString('timeout', strtolower((string) $status['error']));
        $this->assertDirectoryDoesNotExist(storage_path('app/nuclei-runs/'.$id));
    }

    #[Test]
    public function it_refuses_to_start_while_another_nuclei_scan_holds_the_lock(): void
    {
        $lockPath = storage_path('app/scans/.nuclei.lock');

        if (! is_dir(dirname($lockPath))) {
            mkdir(dirname($lockPath), 0777, true);
        }

        $lock = fopen($lockPath, 'c');
        $this->assertIsResource($lock);
        $this->assertTrue(flock($lock, LOCK_EX | LOCK_NB));

        try {
            $scanner = $this->fakeScanner('');
            $id = $this->job('https://example.com');

            $this->assertFalse($scanner->run($id));
            $this->assertSame([], $scanner->captured);

            $status = $this->store->status($id);
            $this->assertNotNull($status);
            $this->assertSame('failed', $status['status']);
            $this->assertSame('Another Nuclei scan is already running.', $status['message']);
            $this->assertFalse($status['report_available']);
            $this->assertNull($this->store->reportJsonl($id));
        } finally {
            flock($lock, LOCK_UN);
            fclose($lock);
        }
    }

    #[Test]
    public function it_fails_clearly_when_nuclei_is_not_installed(): void
    {
        $scanner = new class($this->store) extends NucleiScanner
        {
            public function resolveExecutable(): ?string
            {
                return null;
            }
        };

        $id = $this->job('https://example.com');

        $this->assertFalse($scanner->run($id));

        $status = $this->store->status($id);
        $this->assertNotNull($status);
        $this->assertSame('failed', $status['status']);
        $this->assertStringContainsString('Nuclei is not installed', (string) $status['error']);
    }

    #[Test]
    public function it_never_leaks_query_strings_or_credentials_into_logs(): void
    {
        $scanner = $this->fakeScanner('');
        $id = $this->job('https://example.com/app?token=super-secret-token#frag-secret');

        $this->assertTrue($scanner->run($id));

        $status = $this->store->status($id);
        $this->assertNotNull($status);
        $combinedLog = implode("\n", $status['log'])."\n".(string) $this->store->disk()->get($id.'/nuclei.log');

        $this->assertStringContainsString('https://example.com/app', $combinedLog);
        $this->assertStringNotContainsString('super-secret-token', $combinedLog);
        $this->assertStringNotContainsString('frag-secret', $combinedLog);
    }

    #[Test]
    public function it_respects_configured_nuclei_templates_and_rejects_missing_paths(): void
    {
        $templatesDir = base_path('tests/Fixtures');
        config(['scanner.nuclei.templates' => $templatesDir]);

        $scanner = $this->fakeScanner('');
        $id = $this->job('https://example.com');

        $this->assertTrue($scanner->run($id));
        $tIndex = array_search('-t', $scanner->captured, true);
        $this->assertIsInt($tIndex);
        $this->assertSame(realpath($templatesDir), $scanner->captured[$tIndex + 1]);

        config(['scanner.nuclei.templates' => base_path('tests/Fixtures/does-not-exist-templates')]);
        $badScanner = $this->fakeScanner('');
        $badId = $this->job('https://example.com');

        $this->assertFalse($badScanner->run($badId));
        $this->assertSame([], $badScanner->captured);
        $this->assertSame('failed', $this->store->status($badId)['status']);
        $this->assertStringContainsString('NUCLEI_TEMPLATES', (string) $this->store->status($badId)['error']);
    }

    private function job(string $url): string
    {
        return $this->store->create([
            'url' => $url,
            'profile' => 'safe',
            'assessment_id' => 'A-1',
            'target_id' => 'T-1',
            'target_name' => 'Example',
        ])['id'];
    }

    private function fakeScanner(?string $fixture, bool $successful = true): NucleiScanner
    {
        return new class($this->store, $fixture, $successful) extends NucleiScanner
        {
            /** @var list<string> */
            public array $captured = [];

            public function __construct(
                NucleiScanStore $store,
                private readonly ?string $fixture,
                private readonly bool $successful,
            ) {
                parent::__construct($store);
            }

            protected function executeNuclei(array $arguments, int $timeout, string $id, string $rawUrl, string $sanitizedUrl): bool
            {
                $this->captured = $arguments;

                if ($this->fixture !== null) {
                    $outputIndex = array_search('-o', $arguments, true);
                    if (is_int($outputIndex) && isset($arguments[$outputIndex + 1])) {
                        file_put_contents($arguments[$outputIndex + 1], $this->fixture);
                    }
                }

                return $this->successful;
            }
        };
    }
}
