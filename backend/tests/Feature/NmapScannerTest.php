<?php

namespace Tests\Feature;

use App\Services\Scanning\NmapScanner;
use App\Services\Scanning\NmapScanStore;
use Illuminate\Support\Facades\Storage;
use PHPUnit\Framework\Attributes\Test;
use Symfony\Component\Process\Exception\ProcessTimedOutException;
use Symfony\Component\Process\Process;
use Tests\TestCase;

class NmapScannerTest extends TestCase
{
    private NmapScanStore $store;

    protected function setUp(): void
    {
        parent::setUp();
        Storage::fake('scans');
        config([
            'scanner.scans.disk' => 'scans',
            'scanner.nmap.path' => __FILE__,
            'scanner.nmap.timeout' => 60,
            'scanner.nmap.max_log_lines' => 300,
        ]);
        $this->store = app(NmapScanStore::class);
    }

    #[Test]
    public function it_runs_nmap_with_a_safe_argv_and_counts_the_report(): void
    {
        $fixture = <<<'XML'
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE nmaprun>
<?xml-stylesheet href="file:///usr/share/nmap/nmap.xsl" type="text/xsl"?>
<nmaprun scanner="nmap" version="7.95">
  <host>
    <address addr="93.184.216.34" addrtype="ipv4"/>
    <hostname name="example.com" type="user"/>
    <ports>
      <port protocol="tcp" portid="80"><state state="open"/><service name="http" product="nginx" version="1.25.3"/></port>
      <port protocol="tcp" portid="443"><state state="closed"/><service name="https"/></port>
    </ports>
  </host>
</nmaprun>
XML;

        $scanner = $this->fakeScanner($fixture);
        $id = $this->job('https://example.com');

        $this->assertTrue($scanner->run($id));

        $this->assertSame(realpath(__FILE__), $scanner->captured[0]);
        $this->assertSame('-oX', $scanner->captured[1]);
        $this->assertStringEndsWith('report.xml', (string) $scanner->captured[2]);
        $this->assertSame('--', $scanner->captured[3]);
        $this->assertSame('example.com', $scanner->captured[4]);
        $this->assertCount(5, $scanner->captured);

        $status = $this->store->status($id);
        $this->assertNotNull($status);
        $this->assertSame('completed', $status['status']);
        $this->assertSame(100, $status['progress']);
        $this->assertTrue($status['report_available']);
        $this->assertSame(1, $status['host_count']);
        $this->assertSame(2, $status['port_count']);
        $this->assertSame(1, $status['open_port_count']);
        $this->assertSame(2, $status['service_count']);
        $this->assertSame(1, $status['version_count']);
        $this->assertSame(1, $status['dns_count']);
        $this->assertSame($fixture, $this->store->reportXml($id));
        $this->assertTrue($this->store->disk()->exists($id.'/nmap.log'));
        $this->assertDirectoryDoesNotExist(storage_path('app/nmap-runs/'.$id));
    }

    #[Test]
    public function it_marks_a_completed_empty_scan_as_complete_with_zero_counts(): void
    {
        $scanner = $this->fakeScanner('<nmaprun></nmaprun>');
        $id = $this->job('https://example.com');

        $this->assertTrue($scanner->run($id));

        $status = $this->store->status($id);
        $this->assertNotNull($status);
        $this->assertSame('completed', $status['status']);
        $this->assertTrue($status['report_available']);
        $this->assertSame(0, $status['host_count']);
        $this->assertSame(0, $status['port_count']);
        $this->assertSame(0, $status['open_port_count']);
    }

    #[Test]
    public function it_fails_and_withholds_the_report_when_xml_is_malformed(): void
    {
        $scanner = $this->fakeScanner('<nmaprun><host>');
        $id = $this->job('https://example.com');

        $this->assertFalse($scanner->run($id));

        $status = $this->store->status($id);
        $this->assertNotNull($status);
        $this->assertSame('failed', $status['status']);
        $this->assertFalse($status['report_available']);
        $this->assertNull($this->store->reportXml($id));
        $this->assertStringContainsString('malformed', (string) $status['error']);
    }

    #[Test]
    public function it_rejects_external_doctypes_and_entity_declarations(): void
    {
        $external = '<?xml version="1.0"?><!DOCTYPE nmaprun SYSTEM "http://example.com/nmap.dtd"><nmaprun></nmaprun>';
        $scanner = $this->fakeScanner($external);
        $id = $this->job('https://example.com');

        $this->assertFalse($scanner->run($id));
        $this->assertSame('failed', $this->store->status($id)['status']);
        $this->assertFalse($this->store->status($id)['report_available']);

        $entity = '<?xml version="1.0"?><!DOCTYPE nmaprun [<!ENTITY xxe SYSTEM "file:///etc/passwd">]><nmaprun><host><address addr="&xxe;"/></host></nmaprun>';
        $scanner = $this->fakeScanner($entity);
        $id = $this->job('https://example.com');

        $this->assertFalse($scanner->run($id));
        $this->assertSame('failed', $this->store->status($id)['status']);
        $this->assertNull($this->store->reportXml($id));
    }

    #[Test]
    public function it_rejects_hosts_that_are_not_plain_hostnames_or_ips(): void
    {
        $scanner = $this->fakeScanner('<nmaprun></nmaprun>');
        $id = $this->job('https://example.com;whoami');

        $this->assertFalse($scanner->run($id));

        $this->assertSame([], $scanner->captured);
        $status = $this->store->status($id);
        $this->assertNotNull($status);
        $this->assertSame('failed', $status['status']);
        $this->assertStringContainsString('not a valid hostname', (string) $status['error']);
    }

    #[Test]
    public function it_rejects_urls_with_embedded_credentials(): void
    {
        $scanner = $this->fakeScanner('<nmaprun></nmaprun>');
        $id = $this->job('https://user:pass@example.com');

        $this->assertFalse($scanner->run($id));

        $status = $this->store->status($id);
        $this->assertNotNull($status);
        $this->assertSame('failed', $status['status']);
        $this->assertStringContainsString('credentials', (string) $status['error']);
    }

    #[Test]
    public function it_fails_clearly_when_nmap_is_not_installed(): void
    {
        $scanner = new class($this->store) extends NmapScanner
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
        $this->assertStringContainsString('not installed', (string) $status['error']);
    }

    #[Test]
    public function it_fails_when_nmap_exits_nonzero_even_with_a_valid_report(): void
    {
        $fixture = '<nmaprun><host><address addr="93.184.216.34" addrtype="ipv4"/></host></nmaprun>';
        $scanner = $this->fakeScanner($fixture, false);
        $id = $this->job('https://example.com');

        $this->assertFalse($scanner->run($id));

        $status = $this->store->status($id);
        $this->assertNotNull($status);
        $this->assertSame('failed', $status['status']);
        $this->assertFalse($status['report_available']);
        $this->assertNull($this->store->reportXml($id));
        $this->assertStringContainsString('did not complete', (string) $status['error']);
    }

    #[Test]
    public function it_fails_and_cleans_up_when_nmap_times_out(): void
    {
        $scanner = new class($this->store) extends NmapScanner
        {
            public function __construct(NmapScanStore $store)
            {
                parent::__construct($store);
            }

            protected function executeNmap(array $arguments, int $timeout, string $id): bool
            {
                // Nmap may write a partial report before it is killed.
                file_put_contents($arguments[2], '<nmaprun><host>');

                throw new ProcessTimedOutException(new Process(['nmap']), ProcessTimedOutException::TYPE_GENERAL);
            }
        };

        $id = $this->job('https://example.com');

        $this->assertFalse($scanner->run($id));

        $status = $this->store->status($id);
        $this->assertNotNull($status);
        $this->assertSame('failed', $status['status']);
        $this->assertFalse($status['report_available']);
        $this->assertNull($this->store->reportXml($id));
        $this->assertStringContainsString('timeout', strtolower((string) $status['error']));
        $this->assertDirectoryDoesNotExist(storage_path('app/nmap-runs/'.$id));
    }

    #[Test]
    public function it_refuses_to_start_while_another_scan_holds_the_lock(): void
    {
        $lockPath = storage_path('app/scans/.nmap.lock');

        if (! is_dir(dirname($lockPath))) {
            mkdir(dirname($lockPath), 0777, true);
        }

        $lock = fopen($lockPath, 'c');
        $this->assertIsResource($lock);
        $this->assertTrue(flock($lock, LOCK_EX | LOCK_NB));

        try {
            $scanner = $this->fakeScanner('<nmaprun></nmaprun>');
            $id = $this->job('https://example.com');

            $this->assertFalse($scanner->run($id));
            $this->assertSame([], $scanner->captured);

            $status = $this->store->status($id);
            $this->assertNotNull($status);
            $this->assertSame('failed', $status['status']);
            $this->assertSame('Another scan is already running.', $status['message']);
            $this->assertStringContainsString('Another scan is already running', (string) $status['error']);
            $this->assertNull($this->store->reportXml($id));
        } finally {
            flock($lock, LOCK_UN);
            fclose($lock);
        }
    }

    #[Test]
    public function it_scans_only_the_host_derived_from_the_url(): void
    {
        $scanner = $this->fakeScanner('<nmaprun></nmaprun>');

        $this->assertTrue($scanner->run($this->job('https://Example.COM./some/path?x=1#frag')));
        $this->assertSame('example.com', $scanner->captured[4]);
        $this->assertCount(5, $scanner->captured);

        $this->assertTrue($scanner->run($this->job('https://[2001:db8::1]/')));
        $this->assertSame('2001:db8::1', $scanner->captured[4]);
    }

    #[Test]
    public function it_counts_a_host_without_any_ports(): void
    {
        $fixture = '<nmaprun><host><address addr="93.184.216.34" addrtype="ipv4"/><hostname name="example.com"/></host></nmaprun>';
        $scanner = $this->fakeScanner($fixture);
        $id = $this->job('https://example.com');

        $this->assertTrue($scanner->run($id));

        $status = $this->store->status($id);
        $this->assertNotNull($status);
        $this->assertSame('completed', $status['status']);
        $this->assertSame(1, $status['host_count']);
        $this->assertSame(0, $status['port_count']);
        $this->assertSame(0, $status['open_port_count']);
        $this->assertSame(1, $status['dns_count']);
        $this->assertTrue($status['report_available']);
    }

    #[Test]
    public function it_reports_the_configured_timeout_without_a_hidden_floor(): void
    {
        config(['scanner.nmap.timeout' => 5]);

        $scanner = new class($this->store) extends NmapScanner
        {
            public function __construct(NmapScanStore $store)
            {
                parent::__construct($store);
            }

            public function resolveExecutable(): ?string
            {
                return null;
            }
        };

        $this->assertSame(5, $scanner->health()['timeout']);
    }

    private function job(string $url): string
    {
        return $this->store->create([
            'url' => $url,
            'assessment_id' => 'A-1',
            'target_id' => 'T-1',
            'target_name' => 'Example',
        ])['id'];
    }

    private function fakeScanner(string $fixture, bool $successful = true): NmapScanner
    {
        return new class($this->store, $fixture, $successful) extends NmapScanner
        {
            /** @var list<string> */
            public array $captured = [];

            public function __construct(NmapScanStore $store, private readonly string $fixture, private readonly bool $successful)
            {
                parent::__construct($store);
            }

            protected function executeNmap(array $arguments, int $timeout, string $id): bool
            {
                $this->captured = $arguments;
                file_put_contents($arguments[2], $this->fixture);

                return $this->successful;
            }
        };
    }
}
