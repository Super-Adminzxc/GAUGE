<?php

namespace Tests\Feature;

use App\Enums\MemberStatus;
use App\Models\Role;
use App\Models\User;
use App\Models\Workspace;
use App\Models\WorkspaceMember;
use App\Services\Scanning\NmapScanDispatcher;
use App\Services\Scanning\NmapScanner;
use App\Services\Scanning\NmapScanStore;
use App\Services\Scanning\ScanScopeValidator;
use Database\Seeders\RolePermissionSeeder;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Storage;
use Illuminate\Support\Str;
use Laravel\Sanctum\Sanctum;
use Mockery;
use PHPUnit\Framework\Attributes\Test;
use RuntimeException;
use Tests\TestCase;

class NmapScanTest extends TestCase
{
    use RefreshDatabase;

    private Workspace $workspace;

    protected function setUp(): void
    {
        parent::setUp();
        Storage::fake('scans');
        config(['scanner.scans.disk' => 'scans']);
        $this->seed(RolePermissionSeeder::class);

        $user = User::factory()->create();
        $this->workspace = Workspace::factory()->create();
        $role = Role::query()->where('key', 'assessor')->firstOrFail();

        WorkspaceMember::factory()
            ->for($this->workspace)
            ->for($user)
            ->for($role)
            ->create(['status' => MemberStatus::Active]);

        Sanctum::actingAs($user);
    }

    /** @return array<string, mixed> */
    private function payload(array $overrides = []): array
    {
        return array_merge([
            'url' => 'https://example.com',
            'assessment_id' => 'A-1',
            'target_id' => 'T-1',
            'target' => [
                'name' => 'Example',
                'domain' => 'example.com',
                'authorized_ips' => [],
                'exclusions' => [],
                'authorization_reference' => 'ASSESSMENT-123',
                'valid_from' => '2026-01-01',
                'valid_until' => '2026-12-31',
            ],
            'confirm_authorized' => true,
        ], $overrides);
    }

    #[Test]
    public function it_requires_a_valid_url_and_explicit_authorization_confirmation(): void
    {
        $this->postJson('/api/v1/nmap/scans', ['url' => 'not-a-url'])->assertStatus(422);
        $this->postJson('/api/v1/nmap/scans', ['url' => 'https://example.com'])->assertStatus(422);
        $this->postJson('/api/v1/nmap/scans', ['url' => 'https://example.com', 'confirm_authorized' => false])->assertStatus(422);
        $this->postJson('/api/v1/nmap/scans', ['url' => 'ftp://example.com', 'confirm_authorized' => true])->assertStatus(422);
    }

    #[Test]
    public function it_blocks_private_targets(): void
    {
        $this->mock(NmapScanDispatcher::class, fn ($mock) => $mock->shouldReceive('dispatch')->never());

        $this->postJson('/api/v1/nmap/scans', $this->payload([
            'url' => 'http://127.0.0.1/',
            'target' => [],
        ]))->assertStatus(422);
    }

    #[Test]
    public function it_dispatches_a_scope_checked_nmap_scan_for_an_existing_target(): void
    {
        $this->mock(ScanScopeValidator::class, function ($mock): void {
            $mock->shouldReceive('validate')
                ->once()
                ->with('https://example.com', Mockery::on(static fn (array $target): bool => $target['domain'] === 'example.com'));
        });

        $dispatcher = $this->mock(NmapScanDispatcher::class);
        $dispatcher->shouldReceive('dispatch')->once()->withArgs(static fn (string $id): bool => $id !== '');

        $response = $this->postJson('/api/v1/nmap/scans', $this->payload());

        $response->assertStatus(202)
            ->assertJsonPath('data.url', 'https://example.com')
            ->assertJsonPath('data.status', 'pending')
            ->assertJsonPath('data.progress', 0)
            ->assertJsonPath('data.message', 'Queued')
            ->assertJsonPath('data.report_available', false)
            ->assertJsonPath('data.assessment_id', 'A-1')
            ->assertJsonPath('data.target_id', 'T-1')
            ->assertJsonPath('data.target_name', 'Example')
            ->assertJsonPath('data.host_count', 0)
            ->assertJsonPath('data.open_port_count', 0);

        $this->assertMatchesRegularExpression('/^[0-9A-HJKMNP-TV-Z]{26}$/', (string) $response->json('data.id'));
        $id = $response->json('data.id');
        $this->assertNotNull($this->store()->request($id));
        $this->assertNotNull($this->store()->status($id));
        $storedRequest = $this->store()->request($id);
        $this->assertNotNull($storedRequest);
        $this->assertTrue($storedRequest['confirm_authorized']);
    }

    #[Test]
    public function it_marks_the_scan_failed_when_the_dispatcher_cannot_start(): void
    {
        $this->mock(ScanScopeValidator::class, fn ($mock) => $mock->shouldReceive('validate')->once());

        $id = null;
        $dispatcher = $this->mock(NmapScanDispatcher::class);
        $dispatcher->shouldReceive('dispatch')->once()->andReturnUsing(function (string $scanId) use (&$id): void {
            $id = $scanId;

            throw new RuntimeException('Worker could not start.');
        });

        $response = $this->postJson('/api/v1/nmap/scans', $this->payload());

        $response->assertStatus(500)
            ->assertJsonPath('message', 'Could not start the scan worker.');

        $this->assertNotNull($id);
        $status = $this->store()->status($id);
        $this->assertNotNull($status);
        $this->assertSame('failed', $status['status']);
        $this->assertSame('Could not start the scan worker.', $status['message']);
        $this->assertNotNull($status['finished_at']);
    }

    #[Test]
    public function it_returns_404_409_and_serves_raw_xml_reports(): void
    {
        $this->getJson('/api/v1/nmap/scans/'.Str::ulid())->assertStatus(404);
        $this->getJson('/api/v1/nmap/scans/not-a-scan-id')->assertStatus(404);

        $job = $this->store()->create([
            'workspace_id' => $this->workspace->id,
            'url' => 'https://example.com',
        ]);
        $id = $job['id'];

        $this->getJson("/api/v1/nmap/scans/{$id}/report")->assertStatus(409);

        $report = '<nmaprun><host><address addr="93.184.216.34" addrtype="ipv4"/></host></nmaprun>';
        $this->store()->writeReportXml($id, $report);

        // A report file alone is not enough: the scan must be completed.
        $this->getJson("/api/v1/nmap/scans/{$id}/report")->assertStatus(409);

        $this->store()->update($id, ['report_available' => true, 'status' => 'completed']);

        $this->getJson("/api/v1/nmap/scans/{$id}")
            ->assertOk()
            ->assertJsonPath('data.report_available', true)
            ->assertJsonPath('data.report_url', '/api/v1/nmap/scans/'.$id.'/report');

        $this->get("/api/v1/nmap/scans/{$id}/report")
            ->assertOk()
            ->assertHeader('Content-Type', 'application/xml')
            ->assertSee($report, false);
    }

    #[Test]
    public function it_reports_nmap_health_without_touching_zap_fields(): void
    {
        $this->mock(NmapScanner::class, function ($mock): void {
            $mock->shouldReceive('health')->once()->andReturn([
                'installed' => true,
                'path' => 'C:\\Tools\\nmap.exe',
                'version' => '7.95',
                'dispatch' => 'background',
                'timeout' => 300,
                'private_targets_allowed' => false,
            ]);
        });

        $this->getJson('/api/v1/nmap/health')
            ->assertOk()
            ->assertJsonPath('ok', true)
            ->assertJsonPath('nmap.installed', true)
            ->assertJsonPath('nmap.version', '7.95');
    }

    private function store(): NmapScanStore
    {
        return app(NmapScanStore::class);
    }
}
