<?php

namespace Tests\Feature;

use App\Enums\MemberStatus;
use App\Models\Role;
use App\Models\User;
use App\Models\Workspace;
use App\Models\WorkspaceMember;
use Database\Seeders\RolePermissionSeeder;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Laravel\Sanctum\Sanctum;
use PHPUnit\Framework\Attributes\Test;
use Tests\TestCase;

class WorkspaceDataTest extends TestCase
{
    use RefreshDatabase;

    protected function setUp(): void
    {
        parent::setUp();

        $this->seed(RolePermissionSeeder::class);
    }

    #[Test]
    public function an_admin_can_round_trip_the_workspace_document(): void
    {
        [$admin] = $this->member('admin', $workspace = Workspace::factory()->create());

        Sanctum::actingAs($admin);

        $this->putJson('/api/v1/workspace-data', $this->workspacePayload())
            ->assertOk()
            ->assertJsonPath('data.assessments.0.id', 'A-001')
            ->assertJsonPath('data.assessments.0.assessor', 'Riley')
            ->assertJsonPath('data.targets.0.authorizedIps.0', '192.0.2.10')
            ->assertJsonPath('data.scans.0.rawOutput', '<zap-report />')
            ->assertJsonPath('data.findings.0.remediation.status', 'In progress')
            ->assertJsonPath('data.findings.0.aiAnalysis.explanation', 'A test explanation.')
            ->assertJsonPath('data.checklists.0.items.0.status', 'Passed')
            ->assertJsonPath('data.snapshots.0.score', 72);

        $this->assertDatabaseHas('assessments', [
            'workspace_id' => $workspace->id,
            'client_id' => 'A-001',
            'name' => 'External web assessment',
            'assessor_name' => 'Riley',
        ]);

        $this->assertDatabaseHas('findings', [
            'workspace_id' => $workspace->id,
            'client_id' => 'F-001',
            'status' => 'pending',
            'ai_text' => 'Legacy note',
        ]);

        $this->assertDatabaseHas('scan_artifacts', [
            'kind' => 'raw',
            'content' => '<zap-report />',
        ]);

        $this->getJson('/api/v1/workspace-data')
            ->assertOk()
            ->assertJsonPath('data.assessments.0.id', 'A-001')
            ->assertJsonPath('data.findings.0.id', 'F-001')
            ->assertJsonPath('data.recon.0.kind', 'port')
            ->assertJsonPath('data.profile.role', 'Admin')
            ->assertJsonCount(1, 'data.assessments');
    }

    #[Test]
    public function a_viewer_can_load_and_save_an_unchanged_workspace_but_cannot_change_it(): void
    {
        [$admin, $workspace] = $this->member('admin');
        [$viewer] = $this->member('viewer', $workspace);

        Sanctum::actingAs($admin);
        $this->putJson('/api/v1/workspace-data', $this->workspacePayload())->assertOk();

        Sanctum::actingAs($viewer);
        $document = $this->getJson('/api/v1/workspace-data')
            ->assertOk()
            ->assertJsonPath('data.profile.role', 'Viewer')
            ->json('data');

        $this->putJson('/api/v1/workspace-data', $document)->assertOk();

        $document['assessments'][] = [
            'id' => 'A-002',
            'name' => 'Second assessment',
            'targetId' => null,
            'status' => 'Draft',
            'created' => '2026-12-02',
            'updated' => '2026-12-02',
            'assessor' => 'Viewer',
        ];

        $this->putJson('/api/v1/workspace-data', $document)
            ->assertForbidden()
            ->assertJsonPath('message', 'You do not have permission to perform this action. Missing permission: assessments.create');
    }

    #[Test]
    public function an_assessor_can_verify_a_finding_but_cannot_purge_multiple_assessments(): void
    {
        [$assessor] = $this->member('assessor');

        Sanctum::actingAs($assessor);
        $document = $this->putJson('/api/v1/workspace-data', $this->workspacePayload())
            ->assertOk()
            ->json('data');

        $document['findings'][0]['status'] = 'Confirmed';
        $document['findings'][0]['verdictNote'] = 'Reproduced manually.';

        $this->putJson('/api/v1/workspace-data', $document)->assertOk();

        $this->assertDatabaseHas('finding_verdicts', [
            'decision' => 'confirmed',
            'note' => 'Reproduced manually.',
        ]);

        $document['assessments'][] = [
            'id' => 'A-002',
            'name' => 'Second assessment',
            'targetId' => null,
            'status' => 'Draft',
            'created' => '2026-12-02',
            'updated' => '2026-12-02',
            'assessor' => 'Assessor',
        ];

        $this->putJson('/api/v1/workspace-data', $document)->assertOk();

        $this->putJson('/api/v1/workspace-data', $this->emptyPayload())
            ->assertForbidden()
            ->assertJsonPath('message', 'You do not have permission to perform this action. Missing permission: data.purge');
    }

    #[Test]
    public function workspace_data_is_isolated_between_workspaces(): void
    {
        [$admin, $workspaceA] = $this->member('admin');
        [$otherViewer, $workspaceB] = $this->member('viewer');

        Sanctum::actingAs($admin);
        $this->putJson('/api/v1/workspace-data', $this->workspacePayload())->assertOk();

        Sanctum::actingAs($otherViewer);
        $this->getJson('/api/v1/workspace-data')
            ->assertOk()
            ->assertJsonCount(0, 'data.assessments')
            ->assertJsonCount(0, 'data.findings');

        $this->assertDatabaseMissing('assessments', [
            'workspace_id' => $workspaceB->id,
            'client_id' => 'A-001',
        ]);

        $this->assertDatabaseHas('assessments', [
            'workspace_id' => $workspaceA->id,
            'client_id' => 'A-001',
        ]);
    }

    /**
     * @return array{0: User, 1: Workspace}
     */
    private function member(string $roleKey, ?Workspace $workspace = null): array
    {
        $workspace ??= Workspace::factory()->create();
        $role = Role::query()->where('key', $roleKey)->firstOrFail();
        $user = User::factory()->create();

        WorkspaceMember::factory()
            ->for($workspace)
            ->for($user)
            ->for($role)
            ->create(['status' => MemberStatus::Active, 'joined_at' => now()]);

        return [$user, $workspace];
    }

    /**
     * @return array<string, list<array<string, mixed>>>
     */
    private function emptyPayload(): array
    {
        return [
            'assessments' => [],
            'targets' => [],
            'scans' => [],
            'recon' => [],
            'findings' => [],
            'checklists' => [],
            'snapshots' => [],
        ];
    }

    /**
     * @return array<string, list<array<string, mixed>>>
     */
    private function workspacePayload(): array
    {
        return [
            'assessments' => [[
                'id' => 'A-001',
                'name' => 'External web assessment',
                'targetId' => 'T-001',
                'status' => 'Draft',
                'created' => '2026-12-01',
                'updated' => '2026-12-01',
                'assessor' => 'Riley',
                'dates' => '2026-12-01 - 2026-12-31',
            ]],
            'targets' => [[
                'id' => 'T-001',
                'assessmentId' => 'A-001',
                'name' => 'Production site',
                'url' => 'https://example.com',
                'domain' => 'example.com',
                'authorizedIps' => ['192.0.2.10'],
                'ports' => '80, 443',
                'includedEndpoints' => ['/login'],
                'exclusions' => ['/admin'],
                'authorizationReference' => 'AUTH-123',
                'validFrom' => '2026-12-01',
                'validUntil' => '2026-12-31',
            ]],
            'scans' => [[
                'id' => 'S-001',
                'assessmentId' => 'A-001',
                'targetName' => 'Production site',
                'tool' => 'OWASP ZAP',
                'status' => 'completed',
                'sourceFile' => 'zap-report.json',
                'importedAt' => '2026-12-01 10:30',
                'alertCount' => 4,
                'findingCount' => 1,
                'hostCount' => 1,
                'openPortCount' => 2,
                'rawOutput' => '<zap-report />',
            ]],
            'recon' => [[
                'id' => 'R-001',
                'assessmentId' => 'A-001',
                'kind' => 'port',
                'host' => '192.0.2.10',
                'port' => '443',
                'protocol' => 'tcp',
                'state' => 'open',
                'service' => 'https',
                'value' => '192.0.2.10:443 https open',
                'source' => 'Nmap',
                'collectedAt' => '2026-12-01',
            ]],
            'findings' => [[
                'id' => 'F-001',
                'assessmentId' => 'A-001',
                'severity' => 'High',
                'status' => 'Pending',
                'title' => 'Reflected XSS',
                'endpoint' => 'GET /search',
                'source' => 'OWASP ZAP',
                'date' => '2026-12-01',
                'evidence' => '<script>alert(1)</script>',
                'description' => 'The search parameter reflects unencoded input.',
                'confidence' => 'High',
                'reference' => 'https://owasp.org',
                'ai' => 'Legacy note',
                'aiAnalysis' => [
                    'explanation' => 'A test explanation.',
                    'technical' => 'Technical detail.',
                    'impact' => 'Session compromise.',
                    'whyItMatters' => 'It matters.',
                    'verificationSteps' => ['Open the page.'],
                    'limitations' => 'Advisory only.',
                ],
                'aiRemediation' => [
                    'actions' => ['Encode output.'],
                    'approach' => 'Contextual encoding.',
                    'improvements' => ['Add tests.'],
                    'priority' => 'High',
                    'priorityReason' => 'Remote code execution is not required.',
                    'verificationSteps' => ['Retest the endpoint.'],
                ],
                'aiModel' => 'test-model',
                'aiGeneratedAt' => '2026-12-01 10:30',
                'fix' => 'Encode the output.',
                'impact' => 'Script execution.',
                'pluginId' => '40012',
                'cweid' => '79',
                'method' => 'GET',
                'url' => 'https://example.com/search',
                'param' => 'q',
                'remediation' => [
                    'owner' => 'Riley',
                    'dueDate' => '2026-12-20',
                    'status' => 'In progress',
                    'retestNote' => '',
                ],
            ]],
            'checklists' => [[
                'id' => 'CL-001',
                'assessmentId' => 'A-001',
                'name' => 'OWASP Top 10',
                'items' => [[
                    'id' => 'CLI-001',
                    'label' => 'Access control reviewed',
                    'status' => 'Passed',
                    'note' => 'Checked manually.',
                ]],
            ]],
            'snapshots' => [[
                'id' => 'SS-1',
                'assessmentId' => 'A-001',
                'date' => '2026-12-01',
                'time' => '2026-12-01 10:30',
                'score' => 72,
            ]],
        ];
    }
}
