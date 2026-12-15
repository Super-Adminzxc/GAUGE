<?php

namespace Tests\Feature;

use App\Enums\MemberStatus;
use App\Models\Role;
use App\Models\User;
use App\Models\Workspace;
use App\Models\WorkspaceMember;
use App\Services\Scanning\ScanDispatcher;
use App\Services\Scanning\ScanScopeValidator;
use App\Services\Scanning\ScanStore;
use Database\Seeders\RolePermissionSeeder;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Storage;
use Illuminate\Support\Str;
use Laravel\Sanctum\Sanctum;
use PHPUnit\Framework\Attributes\Test;
use Tests\TestCase;

class StartZapScanTest extends TestCase
{
    use RefreshDatabase;

    private Workspace $workspace;

    protected function setUp(): void
    {
        parent::setUp();
        Storage::fake('scans');
        config(['scanner.scans.disk' => 'scans', 'scanner.zap.allow_active_scan' => false]);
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
            'profile' => 'baseline',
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
        $this->postJson('/api/v1/scans', ['url' => 'not-a-url'])->assertStatus(422);
        $this->postJson('/api/v1/scans', ['url' => 'https://example.com'])->assertStatus(422);
        $this->postJson('/api/v1/scans', ['url' => 'https://example.com', 'confirm_authorized' => false])->assertStatus(422);
        $this->postJson('/api/v1/scans', ['url' => 'ftp://example.com', 'confirm_authorized' => true])->assertStatus(422);
    }

    #[Test]
    public function it_blocks_private_targets(): void
    {
        $this->postJson('/api/v1/scans', $this->payload([
            'url' => 'http://127.0.0.1/',
            'target' => [],
        ]))->assertStatus(422);
    }

    #[Test]
    public function it_dispatches_a_scope_checked_baseline_scan_for_an_existing_target(): void
    {
        $this->mock(ScanScopeValidator::class, function ($mock): void {
            $mock->shouldReceive('validate')
                ->once()
                ->with('https://example.com', \Mockery::on(static fn (array $target): bool => $target['domain'] === 'example.com'));
        });

        $dispatcher = $this->mock(ScanDispatcher::class);
        $dispatcher->shouldReceive('dispatch')->once()->withArgs(static fn (string $id): bool => $id !== '');

        $response = $this->postJson('/api/v1/scans', $this->payload());

        $response->assertStatus(202)
            ->assertJsonPath('data.url', 'https://example.com')
            ->assertJsonPath('data.profile', 'baseline')
            ->assertJsonPath('data.status', 'pending')
            ->assertJsonPath('data.assessment_id', 'A-1')
            ->assertJsonPath('data.target_id', 'T-1')
            ->assertJsonPath('data.target_name', 'Example');

        $id = $response->json('data.id');
        $this->assertNotNull($this->store()->request($id));
    }

    #[Test]
    public function full_scans_require_a_server_side_opt_in(): void
    {
        $this->mock(ScanScopeValidator::class, fn ($mock) => $mock->shouldReceive('validate')->once());
        $this->mock(ScanDispatcher::class, fn ($mock) => $mock->shouldReceive('dispatch')->never());

        $this->postJson('/api/v1/scans', $this->payload(['profile' => 'full']))
            ->assertStatus(422)
            ->assertJsonValidationErrors(['profile']);
    }

    #[Test]
    public function it_returns_404_and_409_and_serves_saved_reports(): void
    {
        $id = (string) Str::ulid();

        $this->getJson("/api/v1/scans/{$id}")->assertStatus(404);
        $this->getJson('/api/v1/scans/not-a-scan-id')->assertStatus(404);

        $store = $this->store();
        $job = $store->create([
            'workspace_id' => $this->workspace->id,
            'url' => 'https://example.com',
            'profile' => 'baseline',
        ]);
        $id = $job['id'];

        $this->getJson("/api/v1/scans/{$id}/report")->assertStatus(409);

        $report = '{"@programName":"ZAP","site":[]}';
        $store->writeReport($id, $report);
        $store->update($id, ['report_available' => true, 'status' => 'completed']);

        $this->get("/api/v1/scans/{$id}/report")
            ->assertOk()
            ->assertHeader('Content-Type', 'application/json')
            ->assertSee($report, false);
    }

    #[Test]
    public function health_reports_scanner_availability(): void
    {
        $this->getJson('/api/v1/health')->assertOk()->assertJsonStructure(['ok', 'zap' => ['installed']]);
    }

    private function store(): ScanStore
    {
        return app(ScanStore::class);
    }
}
