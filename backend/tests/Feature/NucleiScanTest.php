<?php

namespace Tests\Feature;

use App\Enums\MemberStatus;
use App\Models\Role;
use App\Models\User;
use App\Models\Workspace;
use App\Models\WorkspaceMember;
use App\Services\Scanning\NucleiScanDispatcher;
use App\Services\Scanning\NucleiScanner;
use App\Services\Scanning\NucleiScanStore;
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

class NucleiScanTest extends TestCase
{
    use RefreshDatabase;

    private Workspace $workspace;

    protected function setUp(): void
    {
        parent::setUp();
        Storage::fake('scans');
        config([
            'scanner.scans.disk' => 'scans',
            'scanner.nuclei.allow_private_targets' => false,
            'scanner.zap.allow_private_targets' => false,
        ]);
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
            'profile' => 'safe',
            'assessment_id' => 'A-1',
            'target_id' => 'T-1',
            'target' => [
                'name' => 'Example',
                'domain' => 'example.com',
                'authorized_ips' => [],
                'exclusions' => [],
                'authorization_reference' => 'AUTH-2026-001',
                'valid_from' => '2026-01-01',
                'valid_until' => '2026-12-31',
            ],
            'confirm_authorized' => true,
        ], $overrides);
    }

    #[Test]
    public function it_reports_health_when_nuclei_is_missing(): void
    {
        $this->mock(NucleiScanner::class, function ($mock): void {
            $mock->shouldReceive('health')->once()->andReturn([
                'installed' => false,
                'path' => null,
                'version' => null,
                'dispatch' => 'background',
                'timeout' => 600,
                'templates' => null,
                'tags' => 'cve,exposure,misconfig,tech',
                'private_targets_allowed' => false,
            ]);
        });

        $this->getJson('/api/v1/nuclei/health')
            ->assertOk()
            ->assertJsonPath('ok', false)
            ->assertJsonPath('nuclei.installed', false)
            ->assertJsonPath('nuclei.version', null)
            ->assertJsonPath('nuclei.tags', 'cve,exposure,misconfig,tech');
    }

    #[Test]
    public function it_reports_health_and_version_when_nuclei_is_installed(): void
    {
        $this->mock(NucleiScanner::class, function ($mock): void {
            $mock->shouldReceive('health')->once()->andReturn([
                'installed' => true,
                'path' => 'C:\\Tools\\nuclei.exe',
                'version' => '3.3.7',
                'dispatch' => 'background',
                'timeout' => 600,
                'templates' => null,
                'tags' => 'cve,exposure,misconfig,tech',
                'private_targets_allowed' => false,
            ]);
        });

        $this->getJson('/api/v1/nuclei/health')
            ->assertOk()
            ->assertJsonPath('ok', true)
            ->assertJsonPath('nuclei.installed', true)
            ->assertJsonPath('nuclei.version', '3.3.7');
    }

    #[Test]
    public function it_requires_a_valid_url_and_explicit_authorization_confirmation(): void
    {
        $this->postJson('/api/v1/nuclei/scans', ['url' => 'not-a-url'])->assertStatus(422);
        $this->postJson('/api/v1/nuclei/scans', ['url' => 'https://example.com'])->assertStatus(422);
        $this->postJson('/api/v1/nuclei/scans', ['url' => 'https://example.com', 'confirm_authorized' => false])->assertStatus(422);
        $this->postJson('/api/v1/nuclei/scans', ['url' => 'ftp://example.com', 'confirm_authorized' => true])->assertStatus(422);
    }

    #[Test]
    public function it_rejects_unknown_or_active_profiles(): void
    {
        $this->mock(NucleiScanDispatcher::class, fn ($mock) => $mock->shouldReceive('dispatch')->never());

        foreach (['full', 'dast', 'fuzz', 'intrusive', 'all'] as $profile) {
            $this->postJson('/api/v1/nuclei/scans', $this->payload(['profile' => $profile]))
                ->assertStatus(422)
                ->assertJsonValidationErrors('profile');
        }
    }

    #[Test]
    public function it_rejects_out_of_scope_excluded_and_expired_targets(): void
    {
        $this->mock(NucleiScanDispatcher::class, fn ($mock) => $mock->shouldReceive('dispatch')->never());

        $this->postJson('/api/v1/nuclei/scans', $this->payload([
            'url' => 'https://other.example.net',
        ]))->assertStatus(422);

        $this->postJson('/api/v1/nuclei/scans', $this->payload([
            'url' => 'https://example.com/logout',
            'target' => array_merge($this->payload()['target'], ['exclusions' => ['/logout']]),
        ]))->assertStatus(422);

        $this->postJson('/api/v1/nuclei/scans', $this->payload([
            'target' => array_merge($this->payload()['target'], ['valid_until' => '2020-01-01']),
        ]))->assertStatus(422);
    }

    #[Test]
    public function it_blocks_private_targets_unless_nuclei_allow_private_is_enabled(): void
    {
        config(['scanner.zap.allow_private_targets' => true, 'scanner.nuclei.allow_private_targets' => false]);
        $this->mock(NucleiScanDispatcher::class, fn ($mock) => $mock->shouldReceive('dispatch')->never());

        $this->postJson('/api/v1/nuclei/scans', $this->payload([
            'url' => 'http://127.0.0.1/',
            'target' => [],
        ]))->assertStatus(422)
            ->assertJsonValidationErrors('url');
    }

    #[Test]
    public function it_allows_private_targets_when_nuclei_allow_private_is_enabled(): void
    {
        config(['scanner.zap.allow_private_targets' => false, 'scanner.nuclei.allow_private_targets' => true]);
        $this->mock(NucleiScanDispatcher::class, fn ($mock) => $mock->shouldReceive('dispatch')->once());

        $this->postJson('/api/v1/nuclei/scans', $this->payload([
            'url' => 'http://127.0.0.1/',
            'target' => [],
        ]))->assertStatus(202);
    }

    #[Test]
    public function it_dispatches_a_scope_checked_safe_nuclei_scan(): void
    {
        $this->mock(ScanScopeValidator::class, function ($mock): void {
            $mock->shouldReceive('validate')
                ->once()
                ->with(
                    'https://example.com',
                    Mockery::on(static fn (array $target): bool => $target['domain'] === 'example.com'),
                    'scanner.nuclei.allow_private_targets',
                );
        });

        $dispatcher = $this->mock(NucleiScanDispatcher::class);
        $dispatcher->shouldReceive('dispatch')->once()->withArgs(static fn (string $id): bool => $id !== '');

        $response = $this->postJson('/api/v1/nuclei/scans', $this->payload());

        $response->assertStatus(202)
            ->assertJsonPath('data.url', 'https://example.com')
            ->assertJsonPath('data.profile', 'safe')
            ->assertJsonPath('data.status', 'pending')
            ->assertJsonPath('data.progress', 0)
            ->assertJsonPath('data.message', 'Queued')
            ->assertJsonPath('data.report_available', false)
            ->assertJsonPath('data.assessment_id', 'A-1')
            ->assertJsonPath('data.target_id', 'T-1')
            ->assertJsonPath('data.target_name', 'Example')
            ->assertJsonPath('data.result_count', 0)
            ->assertJsonPath('data.critical_count', 0)
            ->assertJsonPath('data.high_count', 0)
            ->assertJsonPath('data.medium_count', 0)
            ->assertJsonPath('data.low_count', 0)
            ->assertJsonPath('data.info_count', 0)
            ->assertJsonMissingPath('data.workspace_id');

        $id = (string) $response->json('data.id');
        $this->assertMatchesRegularExpression('/^[0-9A-HJKMNP-TV-Z]{26}$/', $id);

        $storedRequest = $this->store()->request($id);
        $this->assertNotNull($storedRequest);
        $this->assertTrue($storedRequest['confirm_authorized']);
        $this->assertSame('safe', $storedRequest['profile']);
    }

    #[Test]
    public function it_marks_the_scan_failed_when_the_dispatcher_cannot_start(): void
    {
        $this->mock(ScanScopeValidator::class, fn ($mock) => $mock->shouldReceive('validate')->once());

        $id = null;
        $dispatcher = $this->mock(NucleiScanDispatcher::class);
        $dispatcher->shouldReceive('dispatch')->once()->andReturnUsing(function (string $scanId) use (&$id): void {
            $id = $scanId;

            throw new RuntimeException('Worker could not start.');
        });

        $response = $this->postJson('/api/v1/nuclei/scans', $this->payload());

        $response->assertStatus(500)
            ->assertJsonPath('message', 'Could not start the scan worker.');

        $this->assertNotNull($id);
        $status = $this->store()->status($id);
        $this->assertNotNull($status);
        $this->assertSame('failed', $status['status']);
        $this->assertSame(100, $status['progress']);
        $this->assertFalse($status['report_available']);
        $this->assertSame('Could not start the scan worker.', $status['message']);
        $this->assertNotNull($status['finished_at']);
    }

    #[Test]
    public function it_returns_404_409_and_serves_raw_jsonl_reports_including_empty_reports(): void
    {
        $this->getJson('/api/v1/nuclei/scans/'.Str::ulid())->assertStatus(404);
        $this->getJson('/api/v1/nuclei/scans/not-a-scan-id')->assertStatus(404);

        $job = $this->store()->create([
            'workspace_id' => $this->workspace->id,
            'url' => 'https://example.com',
            'profile' => 'safe',
        ]);
        $id = $job['id'];

        $this->getJson("/api/v1/nuclei/scans/{$id}/report")->assertStatus(409);

        $fixture = (string) file_get_contents(base_path('tests/Fixtures/nuclei-report.jsonl'));
        $this->store()->writeReportJsonl($id, $fixture);

        // A report file alone is not enough: the scan must be completed.
        $this->getJson("/api/v1/nuclei/scans/{$id}/report")->assertStatus(409);

        $this->store()->update($id, ['report_available' => true, 'status' => 'completed', 'result_count' => 3]);

        $this->getJson("/api/v1/nuclei/scans/{$id}")
            ->assertOk()
            ->assertJsonPath('data.report_available', true)
            ->assertJsonPath('data.report_url', '/api/v1/nuclei/scans/'.$id.'/report');

        $this->get("/api/v1/nuclei/scans/{$id}/report")
            ->assertOk()
            ->assertHeader('Content-Type', 'application/x-ndjson')
            ->assertHeader('Content-Disposition', 'inline; filename="gauge-nuclei-'.$id.'.jsonl"')
            ->assertSee($fixture, false);

        // Empty completed report is valid 200 with empty body.
        $emptyJob = $this->store()->create([
            'workspace_id' => $this->workspace->id,
            'url' => 'https://example.com',
            'profile' => 'safe',
        ]);
        $emptyId = $emptyJob['id'];
        $this->store()->writeReportJsonl($emptyId, '');
        $this->store()->update($emptyId, ['report_available' => true, 'status' => 'completed', 'result_count' => 0]);

        $emptyResponse = $this->get("/api/v1/nuclei/scans/{$emptyId}/report")
            ->assertOk()
            ->assertHeader('Content-Type', 'application/x-ndjson');

        $this->assertSame('', $emptyResponse->getContent());
    }

    private function store(): NucleiScanStore
    {
        return app(NucleiScanStore::class);
    }
}
