<?php

namespace Tests\Feature;

use App\Enums\MemberStatus;
use App\Models\Role;
use App\Models\User;
use App\Models\Workspace;
use App\Models\WorkspaceMember;
use App\Services\Scanning\ScanStore;
use Database\Seeders\RolePermissionSeeder;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Notification;
use Illuminate\Support\Facades\Storage;
use Laravel\Sanctum\Sanctum;
use PHPUnit\Framework\Attributes\Test;
use Tests\TestCase;

class RbacEnforcementTest extends TestCase
{
    use RefreshDatabase;

    protected function setUp(): void
    {
        parent::setUp();

        $this->seed(RolePermissionSeeder::class);
    }

    #[Test]
    public function a_viewer_cannot_run_scans_or_invite_members(): void
    {
        [$viewer, $workspace] = $this->member('viewer');

        Sanctum::actingAs($viewer);

        $this->postJson('/api/v1/scans', [
            'url' => 'https://example.com',
            'confirm_authorized' => true,
        ])->assertForbidden()->assertJsonPath('permission', 'scans.run');

        $this->postJson('/api/v1/nmap/scans', [
            'url' => 'https://example.com',
            'confirm_authorized' => true,
        ])->assertForbidden()->assertJsonPath('permission', 'scans.run');

        $this->postJson('/api/v1/nuclei/scans', [
            'url' => 'https://example.com',
            'confirm_authorized' => true,
        ])->assertForbidden()->assertJsonPath('permission', 'scans.run');

        $this->postJson("/api/v1/workspaces/{$workspace->id}/invitations", [
            'email' => 'invitee@gauge.test',
            'role' => 'assessor',
        ])->assertForbidden()->assertJsonPath('permission', 'members.invite');
    }

    #[Test]
    public function a_viewer_can_read_scanner_health(): void
    {
        [$viewer] = $this->member('viewer');

        Sanctum::actingAs($viewer);

        $this->getJson('/api/v1/health')->assertOk();
    }

    #[Test]
    public function an_assessor_can_view_members_but_cannot_change_roles_or_remove_them(): void
    {
        [$assessor, $workspace] = $this->member('assessor');
        [, $target] = $this->addMember($workspace, 'viewer');

        Sanctum::actingAs($assessor);

        $this->getJson("/api/v1/workspaces/{$workspace->id}/members")
            ->assertOk()
            ->assertJsonCount(2, 'data');

        $this->patchJson("/api/v1/workspaces/{$workspace->id}/members/{$target->id}", [
            'role' => 'admin',
        ])->assertForbidden()->assertJsonPath('permission', 'members.update_role');

        $this->deleteJson("/api/v1/workspaces/{$workspace->id}/members/{$target->id}")
            ->assertForbidden()
            ->assertJsonPath('permission', 'members.remove');
    }

    #[Test]
    public function an_admin_can_change_a_members_role_and_the_change_is_logged(): void
    {
        [$admin, $workspace] = $this->member('admin');
        [$targetUser, $target] = $this->addMember($workspace, 'assessor');

        Sanctum::actingAs($admin);

        $this->patchJson("/api/v1/workspaces/{$workspace->id}/members/{$target->id}", [
            'role' => 'viewer',
        ])->assertOk()
            ->assertJsonPath('data.user.id', $targetUser->id)
            ->assertJsonPath('data.role.key', 'viewer');

        $this->assertDatabaseHas('workspace_members', [
            'id' => $target->id,
            'role_id' => Role::query()->where('key', 'viewer')->value('id'),
        ]);

        $this->assertDatabaseHas('activity_logs', [
            'workspace_id' => $workspace->id,
            'actor_id' => $admin->id,
            'action' => 'member.role_updated',
            'subject_id' => $target->id,
        ]);
    }

    #[Test]
    public function the_last_admin_cannot_be_demoted_or_removed(): void
    {
        [$admin, $workspace, $adminMember] = $this->member('admin');

        Sanctum::actingAs($admin);

        $this->patchJson("/api/v1/workspaces/{$workspace->id}/members/{$adminMember->id}", [
            'role' => 'viewer',
        ])->assertStatus(422)->assertJsonValidationErrors('role');

        $this->deleteJson("/api/v1/workspaces/{$workspace->id}/members/{$adminMember->id}")
            ->assertStatus(422)
            ->assertJsonValidationErrors('member');

        $this->assertDatabaseHas('workspace_members', [
            'id' => $adminMember->id,
            'role_id' => Role::query()->where('key', 'admin')->value('id'),
            'status' => MemberStatus::Active->value,
        ]);
    }

    #[Test]
    public function a_second_admin_can_be_demoted(): void
    {
        [$admin, $workspace] = $this->member('admin');
        [, $secondAdmin] = $this->addMember($workspace, 'admin');

        Sanctum::actingAs($admin);

        $this->patchJson("/api/v1/workspaces/{$workspace->id}/members/{$secondAdmin->id}", [
            'role' => 'assessor',
        ])->assertOk()
            ->assertJsonPath('data.role.key', 'assessor');
    }

    #[Test]
    public function an_admin_cannot_manage_members_of_another_workspace(): void
    {
        [$admin] = $this->member('admin');
        $foreign = Workspace::factory()->create();
        [, $foreignMember] = $this->addMember($foreign, 'assessor');

        Sanctum::actingAs($admin);

        $this->getJson("/api/v1/workspaces/{$foreign->id}/members")->assertForbidden();

        $this->patchJson("/api/v1/workspaces/{$foreign->id}/members/{$foreignMember->id}", [
            'role' => 'viewer',
        ])->assertForbidden();
    }

    #[Test]
    public function a_user_without_an_active_workspace_is_denied_scanner_access(): void
    {
        Sanctum::actingAs(User::factory()->create());

        $this->getJson('/api/v1/health')
            ->assertForbidden()
            ->assertJsonPath('message', 'You do not have access to an active workspace.');
    }

    #[Test]
    public function a_suspended_membership_does_not_grant_access(): void
    {
        $user = User::factory()->create();
        $workspace = Workspace::factory()->create();
        $role = Role::query()->where('key', 'admin')->firstOrFail();

        WorkspaceMember::factory()
            ->for($workspace)
            ->for($user)
            ->for($role)
            ->create(['status' => MemberStatus::Suspended]);

        Sanctum::actingAs($user);

        $this->getJson('/api/v1/health')->assertForbidden();
    }

    #[Test]
    public function a_scan_is_only_visible_inside_the_workspace_that_created_it(): void
    {
        Storage::fake('scans');
        config(['scanner.scans.disk' => 'scans']);

        [$viewer] = $this->member('viewer');
        [$otherViewer, $otherWorkspace] = $this->member('viewer');

        $job = app(ScanStore::class)->create([
            'workspace_id' => $otherWorkspace->id,
            'url' => 'https://example.com',
            'profile' => 'baseline',
        ]);

        Sanctum::actingAs($viewer);

        $this->getJson('/api/v1/scans/'.$job['id'])->assertNotFound();
        $this->getJson('/api/v1/scans/'.$job['id'].'/report')->assertNotFound();

        Sanctum::actingAs($otherViewer);

        $this->getJson('/api/v1/scans/'.$job['id'])
            ->assertOk()
            ->assertJsonPath('data.id', $job['id'])
            ->assertJsonMissingPath('data.workspace_id');
    }

    #[Test]
    public function an_admin_can_invite_to_a_workspace_while_another_workspace_is_active(): void
    {
        Notification::fake();

        [$admin, $workspace] = $this->member('admin');
        $otherWorkspace = Workspace::factory()->create();
        $viewerRole = Role::query()->where('key', 'viewer')->firstOrFail();

        WorkspaceMember::factory()
            ->for($otherWorkspace)
            ->for($admin)
            ->for($viewerRole)
            ->create(['status' => MemberStatus::Active]);

        Sanctum::actingAs($admin);

        $this->withSession(['active_workspace_id' => $otherWorkspace->id])
            ->postJson("/api/v1/workspaces/{$workspace->id}/invitations", [
                'email' => 'invitee@gauge.test',
                'role' => 'assessor',
            ])->assertStatus(202);

        $this->assertDatabaseHas('workspace_invitations', [
            'workspace_id' => $workspace->id,
            'email' => 'invitee@gauge.test',
        ]);

        $this->assertDatabaseHas('activity_logs', [
            'workspace_id' => $workspace->id,
            'actor_id' => $admin->id,
            'action' => 'member.invited',
        ]);
    }

    /**
     * @return array{0: User, 1: Workspace, 2: WorkspaceMember, 3: Role}
     */
    private function member(string $roleKey): array
    {
        $workspace = Workspace::factory()->create();
        $role = Role::query()->where('key', $roleKey)->firstOrFail();
        $user = User::factory()->create();

        $member = WorkspaceMember::factory()
            ->for($workspace)
            ->for($user)
            ->for($role)
            ->create(['status' => MemberStatus::Active, 'joined_at' => now()]);

        return [$user, $workspace, $member, $role];
    }

    /**
     * @return array{0: User, 1: WorkspaceMember, 2: Role}
     */
    private function addMember(Workspace $workspace, string $roleKey): array
    {
        $role = Role::query()->where('key', $roleKey)->firstOrFail();
        $user = User::factory()->create();

        $member = WorkspaceMember::factory()
            ->for($workspace)
            ->for($user)
            ->for($role)
            ->create(['status' => MemberStatus::Active, 'joined_at' => now()]);

        return [$user, $member, $role];
    }
}
