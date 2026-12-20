<?php

namespace Tests\Feature;

use App\Services\Scanning\SslyzeScanner;
use App\Services\Scanning\SslyzeScanStore;
use Illuminate\Support\Facades\File;
use Illuminate\Support\Facades\Storage;
use Illuminate\Support\Str;
use PHPUnit\Framework\Attributes\Test;
use RuntimeException;
use stdClass;
use Symfony\Component\Process\Exception\ProcessTimedOutException;
use Symfony\Component\Process\Process;
use Tests\TestCase;

class SslyzeScannerTest extends TestCase
{
    private SslyzeScanStore $store;

    private string $fakeExecutable;

    /** @var list<string> */
    private array $temporaryExecutables = [];

    protected function setUp(): void
    {
        parent::setUp();
        Storage::fake('scans');
        $this->fakeExecutable = $this->makeExecutableFile();
        config([
            'scanner.scans.disk' => 'scans',
            'scanner.sslyze.path' => $this->fakeExecutable,
            'scanner.sslyze.timeout' => 60,
            'scanner.sslyze.max_log_lines' => 300,
            'scanner.sslyze.max_report_bytes' => 10 * 1024 * 1024,
        ]);
        $this->store = app(SslyzeScanStore::class);
    }

    protected function tearDown(): void
    {
        foreach ($this->temporaryExecutables as $path) {
            if (is_file($path)) {
                @unlink($path);
            }
        }

        parent::tearDown();
    }

    #[Test]
    public function it_builds_the_exact_safe_argv_and_preserves_a_valid_report_byte_for_byte(): void
    {
        $fixture = (string) file_get_contents(base_path('tests/Fixtures/sslyze-report.json'));
        $scanner = $this->fakeScanner($fixture);
        $id = $this->job('https://tls.example.com/');

        $this->assertTrue($scanner->run($id));

        $reportPath = storage_path('app/sslyze-runs/'.$id).DIRECTORY_SEPARATOR.'report.json';
        $expectedArguments = [
            realpath($this->fakeExecutable),
            '--json_out',
            $reportPath,
            '--certinfo',
            '--sslv2',
            '--sslv3',
            '--tlsv1',
            '--tlsv1_1',
            '--tlsv1_2',
            '--tlsv1_3',
            '--compression',
            '--early_data',
            '--openssl_ccs',
            '--heartbleed',
            '--robot',
            '--reneg',
            '--resum',
            '--fallback',
            '--supported_groups',
            'tls.example.com:443',
        ];
        $this->assertSame($expectedArguments, $scanner->captured);
        $this->assertCount(20, $scanner->captured);

        foreach (['--targets_in', '-p', '--http_headers', '--http_cookies', '--http_user_agent', '--proxy', '--cert', '--key', '--json_out_single', '--quiet', '--verbose', '--mozilla_config', '--slow_connection', '--starttls'] as $forbidden) {
            $this->assertNotContains($forbidden, $scanner->captured);
        }

        $status = $this->store->status($id);
        $this->assertNotNull($status);
        $this->assertSame('completed', $status['status']);
        $this->assertSame(100, $status['progress']);
        $this->assertSame('Scan complete', $status['message']);
        $this->assertTrue($status['report_available']);
        $this->assertNull($status['error']);
        $this->assertNotNull($status['started_at']);
        $this->assertNotNull($status['finished_at']);

        $this->assertSame($fixture, $this->store->reportJson($id));
        $this->assertTrue($this->store->hasReport($id));
        $this->assertTrue($this->store->disk()->exists($id.'/report.json'));
        $this->assertTrue($this->store->disk()->exists($id.'/sslyze.log'));
        $this->assertTrue($this->store->disk()->exists($id.'/request.json'));
        $this->assertTrue($this->store->disk()->exists($id.'/status.json'));
        $this->assertFalse($this->store->disk()->exists($id.'/report.jsonl'));
        $this->assertFalse($this->store->disk()->exists($id.'/report.xml'));
        $this->assertFalse($this->store->disk()->exists($id.'/zap.log'));
        $this->assertFalse($this->store->disk()->exists($id.'/nmap.log'));
        $this->assertFalse($this->store->disk()->exists($id.'/nuclei.log'));

        $this->assertSame(['server_count' => 2], $scanner->analyzeReport($fixture));

        $combinedLog = implode("\n", $status['log'])."\n".(string) $this->store->disk()->get($id.'/sslyze.log');
        $this->assertStringContainsString('https://tls.example.com:443', $combinedLog);
        $this->assertStringContainsString('--certinfo', $combinedLog);
        $this->assertStringContainsString('tls.example.com:443', $combinedLog);
        $this->assertStringNotContainsString('--regular', $combinedLog);

        $this->assertDirectoryDoesNotExist(storage_path('app/sslyze-runs/'.$id));
        $this->assertLockIsFree();
    }

    #[Test]
    public function it_derives_host_and_port_for_https_http_explicit_ports_and_ipv6(): void
    {
        $cases = [
            'https://example.com/path?x=1' => 'example.com:443',
            'http://example.com' => 'example.com:80',
            'https://example.com:8443/login' => 'example.com:8443',
            'http://[2001:db8::1]/' => '[2001:db8::1]:80',
            'https://[2001:db8::1]:9443/path' => '[2001:db8::1]:9443',
        ];

        foreach ($cases as $url => $expectedTarget) {
            $scanner = $this->fakeScanner($this->zeroFindingReport());
            $id = $this->job($url);

            $this->assertTrue($scanner->run($id), "Expected success for {$url}");
            $captured = $scanner->captured;
            $this->assertSame($expectedTarget, $captured[array_key_last($captured)] ?? null, "Unexpected SSLyze target for {$url}");

            $status = $this->store->status($id);
            $this->assertNotNull($status);
            $this->assertSame('completed', $status['status']);
            $this->assertTrue($status['report_available']);
        }
    }

    #[Test]
    public function it_rejects_urls_with_credentials_invalid_hosts_or_ports_spaces_metacharacters_and_leading_hyphen(): void
    {
        $badUrls = [
            'https://user:pass@example.com',
            'https://user@example.com/login',
            'https://example.com;whoami',
            'https://example.com|id',
            'https://example.com&whoami',
            'https://example.com/path with spaces',
            'https://example.com/$(id)',
            'https://example.com/`id`',
            'https://example.com/path>out',
            '-u',
            '-https://example.com',
            'https://bad_host.example.com',
            'https://-bad.example.com',
            'https://example..com',
            'https://example.com:0',
            'https://example.com:99999',
            'https://example.com:abc',
            'ftp://example.com',
            'https://example.com/#fragment',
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
            $this->assertNull($this->store->reportJson($id));
            $this->assertDirectoryDoesNotExist(storage_path('app/sslyze-runs/'.$id));
            $this->assertLockIsFree();
        }
    }

    #[Test]
    public function it_accepts_a_valid_zero_finding_report_as_a_completed_scan(): void
    {
        $report = $this->zeroFindingReport();
        $scanner = $this->fakeScanner($report);
        $id = $this->job('https://zero.example.com/');

        $this->assertTrue($scanner->run($id));

        $status = $this->store->status($id);
        $this->assertNotNull($status);
        $this->assertSame('completed', $status['status']);
        $this->assertTrue($status['report_available']);
        $this->assertSame($report, $this->store->reportJson($id));
        $this->assertSame(['server_count' => 1], $scanner->analyzeReport($report));
    }

    #[Test]
    public function it_accepts_a_host_fallback_and_numeric_string_port_in_a_valid_report(): void
    {
        $report = json_encode([
            'server_scan_results' => [
                [
                    'server_location' => ['host' => 'fallback.example.com', 'port' => '443'],
                    'connectivity_status' => 'COMPLETED',
                    'connectivity_error_trace' => null,
                    'scan_result' => new stdClass,
                ],
            ],
        ]);

        $this->assertIsString($report);
        $scanner = $this->fakeScanner($report);
        $id = $this->job('https://fallback.example.com/');

        $this->assertTrue($scanner->run($id));
        $this->assertSame(['server_count' => 1], $scanner->analyzeReport($report));
        $this->assertSame($report, $this->store->reportJson($id));
    }

    #[Test]
    public function it_fails_on_nonzero_exit_even_with_a_valid_report(): void
    {
        $fixture = (string) file_get_contents(base_path('tests/Fixtures/sslyze-report.json'));
        $scanner = $this->fakeScanner($fixture, false);
        $id = $this->job('https://tls.example.com/');

        $this->assertFalse($scanner->run($id));

        $status = $this->store->status($id);
        $this->assertNotNull($status);
        $this->assertSame('failed', $status['status']);
        $this->assertSame(100, $status['progress']);
        $this->assertFalse($status['report_available']);
        $this->assertNull($this->store->reportJson($id));
        $this->assertFalse($this->store->hasReport($id));
        $this->assertDirectoryDoesNotExist(storage_path('app/sslyze-runs/'.$id));
        $this->assertLockIsFree();
    }

    #[Test]
    public function it_fails_and_cleans_up_on_timeout(): void
    {
        $scanner = new class($this->store) extends SslyzeScanner
        {
            protected function executeSslyze(array $arguments, int $timeout, string $id, string $rawUrl, string $sanitizedUrl): bool
            {
                $outputIndex = array_search('--json_out', $arguments, true);

                if (is_int($outputIndex) && isset($arguments[$outputIndex + 1])) {
                    file_put_contents($arguments[$outputIndex + 1], '{"server_scan_results":[');
                }

                throw new ProcessTimedOutException(new Process(['sslyze']), ProcessTimedOutException::TYPE_GENERAL);
            }
        };

        $id = $this->job('https://tls.example.com/');

        $this->assertFalse($scanner->run($id));

        $status = $this->store->status($id);
        $this->assertNotNull($status);
        $this->assertSame('failed', $status['status']);
        $this->assertSame(100, $status['progress']);
        $this->assertFalse($status['report_available']);
        $this->assertNull($this->store->reportJson($id));
        $this->assertStringContainsString('timeout', strtolower((string) $status['error']));
        $this->assertDirectoryDoesNotExist(storage_path('app/sslyze-runs/'.$id));
        $this->assertLockIsFree();
    }

    #[Test]
    public function it_fails_on_missing_malformed_incomplete_or_oversized_reports(): void
    {
        $location = ['hostname' => 'example.com', 'port' => 443];

        $invalidReports = [
            'missing report file' => null,
            'malformed JSON' => '{not json}',
            'top-level list' => '[]',
            'top-level string' => '"nope"',
            'missing server_scan_results' => '{"sslyze_version":"7.0.0"}',
            'server_scan_results object' => '{"server_scan_results":{}}',
            'empty server_scan_results' => '{"server_scan_results":[]}',
            'non-object entry' => '{"server_scan_results":["nope"]}',
            'missing server_location' => $this->reportJson(['connectivity_status' => 'COMPLETED', 'scan_result' => new stdClass]),
            'missing hostname' => $this->reportJson([
                'server_location' => ['port' => 443],
                'connectivity_status' => 'COMPLETED',
                'scan_result' => new stdClass,
            ]),
            'empty hostname' => $this->reportJson([
                'server_location' => ['hostname' => '   ', 'port' => 443],
                'connectivity_status' => 'COMPLETED',
                'scan_result' => new stdClass,
            ]),
            'missing port' => $this->reportJson([
                'server_location' => ['hostname' => 'example.com'],
                'connectivity_status' => 'COMPLETED',
                'scan_result' => new stdClass,
            ]),
            'zero port' => $this->reportJson([
                'server_location' => ['hostname' => 'example.com', 'port' => 0],
                'connectivity_status' => 'COMPLETED',
                'scan_result' => new stdClass,
            ]),
            'non-numeric port' => $this->reportJson([
                'server_location' => ['hostname' => 'example.com', 'port' => 'https'],
                'connectivity_status' => 'COMPLETED',
                'scan_result' => new stdClass,
            ]),
            'missing connectivity status' => $this->reportJson([
                'server_location' => $location,
                'scan_result' => new stdClass,
            ]),
            'non-completed connectivity' => $this->reportJson([
                'server_location' => $location,
                'connectivity_status' => 'ERROR',
                'connectivity_error_trace' => 'Server rejected the connection',
                'scan_result' => null,
            ]),
            'completed with connectivity error trace' => $this->reportJson([
                'server_location' => $location,
                'connectivity_status' => 'COMPLETED',
                'connectivity_error_trace' => 'Could not connect to the server',
                'scan_result' => new stdClass,
            ]),
            'missing scan_result' => $this->reportJson([
                'server_location' => $location,
                'connectivity_status' => 'COMPLETED',
            ]),
            'null scan_result' => $this->reportJson([
                'server_location' => $location,
                'connectivity_status' => 'COMPLETED',
                'scan_result' => null,
            ]),
            'string scan_result' => $this->reportJson([
                'server_location' => $location,
                'connectivity_status' => 'COMPLETED',
                'scan_result' => 'invalid',
            ]),
            'list scan_result' => $this->reportJson([
                'server_location' => $location,
                'connectivity_status' => 'COMPLETED',
                'scan_result' => [],
            ]),
        ];

        foreach ($invalidReports as $label => $badReport) {
            $scanner = $this->fakeScanner($badReport);
            $id = $this->job('https://example.com/');

            $this->assertFalse($scanner->run($id), "Expected failure for {$label}");

            $status = $this->store->status($id);
            $this->assertNotNull($status);
            $this->assertSame('failed', $status['status'], "Expected failed status for {$label}");
            $this->assertFalse($status['report_available'], "Report must not be available for {$label}");
            $this->assertNull($this->store->reportJson($id), "No report must be stored for {$label}");
            $this->assertDirectoryDoesNotExist(storage_path('app/sslyze-runs/'.$id), "Temp dir must be cleaned for {$label}");
            $this->assertLockIsFree();
        }

        config(['scanner.sslyze.max_report_bytes' => 50]);
        $validSmallReport = $this->zeroFindingReport();
        $this->assertGreaterThan(50, strlen($validSmallReport));

        $oversizedScanner = $this->fakeScanner($validSmallReport);
        $oversizedId = $this->job('https://example.com/');

        $this->assertFalse($oversizedScanner->run($oversizedId));
        $status = $this->store->status($oversizedId);
        $this->assertNotNull($status);
        $this->assertSame('failed', $status['status']);
        $this->assertFalse($status['report_available']);
        $this->assertNull($this->store->reportJson($oversizedId));
        $this->assertStringContainsString('larger than the allowed limit', (string) $status['error']);
        $this->assertLockIsFree();

        config(['scanner.sslyze.max_report_bytes' => 10 * 1024 * 1024]);
        $this->expectException(RuntimeException::class);
        $this->expectExceptionMessage('larger than the allowed limit');

        app(SslyzeScanner::class)->analyzeReport(str_repeat('x', 10 * 1024 * 1024 + 1));
    }

    #[Test]
    public function it_fails_clearly_when_sslyze_is_not_installed(): void
    {
        $scanner = new class($this->store) extends SslyzeScanner
        {
            public function resolveExecutable(): ?string
            {
                return null;
            }
        };

        $id = $this->job('https://example.com/');

        $this->assertFalse($scanner->run($id));

        $status = $this->store->status($id);
        $this->assertNotNull($status);
        $this->assertSame('failed', $status['status']);
        $this->assertFalse($status['report_available']);
        $this->assertSame(
            'SSLyze is not installed. Set SSLYZE_PATH or install SSLyze and make sslyze available on PATH.',
            $status['error'],
        );
        $this->assertNull($this->store->reportJson($id));
        $this->assertDirectoryDoesNotExist(storage_path('app/sslyze-runs/'.$id));
        $this->assertLockIsFree();
    }

    #[Test]
    public function it_never_leaks_query_strings_into_logs_or_errors(): void
    {
        $scanner = $this->fakeScanner($this->zeroFindingReport());
        $id = $this->job('https://example.com/app?token=super-secret-token');

        $this->assertTrue($scanner->run($id));

        $status = $this->store->status($id);
        $this->assertNotNull($status);
        $combinedLog = implode("\n", $status['log'])."\n".(string) $this->store->disk()->get($id.'/sslyze.log');

        $this->assertStringContainsString('https://example.com:443', $combinedLog);
        $this->assertStringNotContainsString('super-secret-token', $combinedLog);
        $this->assertStringNotContainsString('/app', $combinedLog);

        $failingScanner = new class($this->store) extends SslyzeScanner
        {
            protected function executeSslyze(array $arguments, int $timeout, string $id, string $rawUrl, string $sanitizedUrl): bool
            {
                throw new RuntimeException('SSLyze failed for '.$rawUrl);
            }
        };
        $failedId = $this->job('https://example.com/app?token=super-secret-token');

        $this->assertFalse($failingScanner->run($failedId));

        $failedStatus = $this->store->status($failedId);
        $this->assertNotNull($failedStatus);
        $failedLog = implode("\n", $failedStatus['log'])."\n".(string) $this->store->disk()->get($failedId.'/sslyze.log');
        $this->assertStringNotContainsString('super-secret-token', $failedLog);
        $this->assertStringNotContainsString('super-secret-token', (string) $failedStatus['error']);
        $this->assertStringContainsString('https://example.com:443', (string) $failedStatus['error']);
    }

    #[Test]
    public function it_refuses_to_start_while_another_sslyze_scan_holds_the_lock(): void
    {
        $lockPath = storage_path('app/scans/.sslyze.lock');

        if (! is_dir(dirname($lockPath))) {
            mkdir(dirname($lockPath), 0777, true);
        }

        $lock = fopen($lockPath, 'c');
        $this->assertIsResource($lock);
        $this->assertTrue(flock($lock, LOCK_EX | LOCK_NB));

        try {
            $scanner = $this->fakeScanner($this->zeroFindingReport());
            $id = $this->job('https://example.com/');

            $this->assertFalse($scanner->run($id));
            $this->assertSame([], $scanner->captured);

            $status = $this->store->status($id);
            $this->assertNotNull($status);
            $this->assertSame('failed', $status['status']);
            $this->assertSame('Another SSLyze scan is already running.', $status['message']);
            $this->assertFalse($status['report_available']);
            $this->assertNull($this->store->reportJson($id));
            $this->assertDirectoryDoesNotExist(storage_path('app/sslyze-runs/'.$id));
        } finally {
            flock($lock, LOCK_UN);
            fclose($lock);
        }
    }

    #[Test]
    public function it_does_not_touch_zap_nmap_or_nuclei_lock_files(): void
    {
        $directory = storage_path('app/scans');
        File::ensureDirectoryExists($directory);

        $sentinels = [
            '.zap.lock' => 'zap-sentinel',
            '.nmap.lock' => 'nmap-sentinel',
            '.nuclei.lock' => 'nuclei-sentinel',
        ];
        $created = [];

        foreach ($sentinels as $name => $content) {
            $path = $directory.DIRECTORY_SEPARATOR.$name;

            if (! file_exists($path)) {
                file_put_contents($path, $content);
                $created[] = $path;
            } else {
                $sentinels[$name] = (string) file_get_contents($path);
            }
        }

        try {
            $scanner = $this->fakeScanner($this->zeroFindingReport());
            $id = $this->job('https://example.com/');

            $this->assertTrue($scanner->run($id));
            $this->assertSame('completed', $this->store->status($id)['status'] ?? null);
            $this->assertLockIsFree();

            foreach ($sentinels as $name => $content) {
                $path = $directory.DIRECTORY_SEPARATOR.$name;
                $this->assertSame($content, (string) file_get_contents($path), "Expected {$name} to remain untouched");
            }
        } finally {
            foreach ($created as $path) {
                @unlink($path);
            }
        }
    }

    private function job(string $url): string
    {
        return $this->store->create([
            'url' => $url,
            'profile' => 'tls',
            'assessment_id' => 'A-1',
            'target_id' => 'T-1',
            'target_name' => 'Example',
        ])['id'];
    }

    private function fakeScanner(?string $fixture, bool $successful = true): SslyzeScanner
    {
        return new class($this->store, $fixture, $successful) extends SslyzeScanner
        {
            /** @var list<string> */
            public array $captured = [];

            public function __construct(
                SslyzeScanStore $store,
                private readonly ?string $fixture,
                private readonly bool $successful,
            ) {
                parent::__construct($store);
            }

            protected function executeSslyze(array $arguments, int $timeout, string $id, string $rawUrl, string $sanitizedUrl): bool
            {
                $this->captured = $arguments;

                if ($this->fixture !== null) {
                    $outputIndex = array_search('--json_out', $arguments, true);

                    if (is_int($outputIndex) && isset($arguments[$outputIndex + 1])) {
                        file_put_contents($arguments[$outputIndex + 1], $this->fixture);
                    }
                }

                return $this->successful;
            }
        };
    }

    private function zeroFindingReport(): string
    {
        return (string) json_encode([
            'server_scan_results' => [
                [
                    'server_location' => [
                        'hostname' => 'zero.example.com',
                        'port' => 443,
                        'connection_type' => 'DIRECT',
                    ],
                    'connectivity_status' => 'COMPLETED',
                    'connectivity_error_trace' => null,
                    'scan_result' => new stdClass,
                ],
            ],
        ]);
    }

    /**
     * @param  array<string, mixed>  $serverResult
     */
    private function reportJson(array $serverResult): string
    {
        return (string) json_encode(['server_scan_results' => [$serverResult]]);
    }

    private function makeExecutableFile(): string
    {
        $directory = storage_path('framework/testing');
        File::ensureDirectoryExists($directory);
        $path = $directory.DIRECTORY_SEPARATOR.'sslyze-fake-'.Str::lower(Str::random(10));
        file_put_contents($path, "#!/bin/sh\nexit 0\n");

        if (PHP_OS_FAMILY !== 'Windows') {
            chmod($path, 0755);
        }

        $this->temporaryExecutables[] = $path;

        return $path;
    }

    private function assertLockIsFree(): void
    {
        $lockPath = storage_path('app/scans/.sslyze.lock');

        if (! is_dir(dirname($lockPath))) {
            mkdir(dirname($lockPath), 0777, true);
        }

        $handle = fopen($lockPath, 'c');
        $this->assertIsResource($handle);
        $this->assertTrue(flock($handle, LOCK_EX | LOCK_NB), 'Expected the .sslyze.lock to be released');

        flock($handle, LOCK_UN);
        fclose($handle);
    }
}
