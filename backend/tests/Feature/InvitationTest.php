<?php

namespace Tests\Feature;

use App\Enums\MemberStatus;
use App\Models\AuthEvent;
use App\Models\Role;
use App\Models\User;
use App\Models\Workspace;
use App\Models\WorkspaceInvitation;
use App\Models\WorkspaceMember;
use App\Notifications\WorkspaceInvitationNotification;
use Database\Seeders\RolePermissionSeeder;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Hash;
use Illuminate\Support\Facades\Notification;
use Illuminate\Support\Str;
use Laravel\Sanctum\Sanctum;
use PHPUnit\Framework\Attributes\Test;
use Tests\TestCase;

class InvitationTest extends TestCase
{
    use RefreshDatabase;

    protected function setUp(): void
    {
        parent::setUp();

        $this->seed(RolePermissionSeeder::class);
    }

    #[Test]
    public function an_invitation_can_be_previewed_without_authentication(): void
    {
        [$invitation, $token] = $this->invitation();

        $this->getJson('/api/v1/auth/invitations/'.$token)
            ->assertOk()
            ->assertJsonPath('data.email', $invitation->email)
            ->assertJsonPath('data.workspace.id', $invitation->workspace_id)
            ->assertJsonPath('data.role.key', 'assessor')
            ->assertJsonMissingPath('data.token_hash');
    }

    #[Test]
    public function a_guest_can_accept_an_invitation_and_is_signed_in(): void
    {
        [$invitation, $token] = $this->invitation();

        $response = $this->withHeader('Origin', 'http://localhost:5173')
            ->postJson('/api/v1/auth/invitations/'.$token, [
                'name' => 'New Assessor',
                'password' => 'new-password-123',
                'password_confirmation' => 'new-password-123',
            ]);

        $response->assertOk()
            ->assertJsonPath('data.user.email', $invitation->email)
            ->assertJsonPath('data.active_workspace.id', $invitation->workspace_id)
            ->assertJsonPath('data.memberships.0.role.key', 'assessor');

        $user = User::query()->where('email', $invitation->email)->firstOrFail();

        $this->assertTrue(Hash::check('new-password-123', $user->password));
        $this->assertNotNull($user->email_verified_at);
        $this->assertDatabaseHas('workspace_members', [
            'workspace_id' => $invitation->workspace_id,
            'user_id' => $user->id,
            'role_id' => $invitation->role_id,
            'status' => MemberStatus::Active->value,
        ]);
        $this->assertNotNull($invitation->fresh()?->accepted_at);
        $this->assertDatabaseHas('auth_events', [
            'user_id' => $user->id,
            'event' => AuthEvent::INVITATION_ACCEPTED,
        ]);

        $this->assertDatabaseHas('activity_logs', [
            'workspace_id' => $invitation->workspace_id,
            'actor_id' => $user->id,
            'action' => 'member.joined',
        ]);
    }

    #[Test]
    public function a_signed_in_user_must_match_the_invited_email(): void
    {
        [$invitation, $token] = $this->invitation();
        $other = User::factory()->create();

        Sanctum::actingAs($other);

        $this->postJson('/api/v1/auth/invitations/'.$token)->assertForbidden();
    }

    #[Test]
    public function an_expired_invitation_cannot_be_accepted(): void
    {
        [$invitation, $token] = $this->invitation();
        $invitation->forceFill(['expires_at' => now()->subDay()])->save();

        $this->postJson('/api/v1/auth/invitations/'.$token, [
            'name' => 'Late Assessor',
            'password' => 'new-password-123',
            'password_confirmation' => 'new-password-123',
        ])->assertStatus(410);
    }

    #[Test]
    public function an_existing_member_cannot_accept_a_second_time(): void
    {
        [$invitation, $token] = $this->invitation();

        $user = User::factory()->create(['email' => $invitation->email]);
        WorkspaceMember::factory()
            ->for($invitation->workspace)
            ->for($user)
            ->for($invitation->role)
            ->create(['status' => MemberStatus::Active]);

        Sanctum::actingAs($user);

        $this->postJson('/api/v1/auth/invitations/'.$token)->assertStatus(409);
    }

    #[Test]
    public function an_admin_can_send_a_workspace_invitation(): void
    {
        Notification::fake();

        [$admin, $workspace] = $this->member('admin');

        Sanctum::actingAs($admin);

        $this->postJson('/api/v1/workspaces/'.$workspace->id.'/invitations', [
            'email' => 'invitee@gauge.test',
            'role' => 'assessor',
        ])->assertStatus(202);

        $this->assertDatabaseHas('workspace_invitations', [
            'workspace_id' => $workspace->id,
            'email' => 'invitee@gauge.test',
            'accepted_at' => null,
        ]);

        Notification::assertSentOnDemand(WorkspaceInvitationNotification::class);
    }

    #[Test]
    public function a_viewer_cannot_send_workspace_invitations(): void
    {
        [$viewer, $workspace] = $this->member('viewer');

        Sanctum::actingAs($viewer);

        $this->postJson('/api/v1/workspaces/'.$workspace->id.'/invitations', [
            'email' => 'invitee@gauge.test',
            'role' => 'assessor',
        ])->assertForbidden();
    }

    /**
     * @return array{0: WorkspaceInvitation, 1: string}
     */
    private function invitation(string $roleKey = 'assessor'): array
    {
        $workspace = Workspace::factory()->create();
        $role = Role::query()->where('key', $roleKey)->firstOrFail();
        $inviter = User::factory()->create();
        $token = Str::random(64);

        $invitation = WorkspaceInvitation::factory()
            ->for($workspace)
            ->for($role)
            ->create([
                'email' => 'invitee@gauge.test',
                'token_hash' => WorkspaceInvitation::hashToken($token),
                'invited_by' => $inviter->id,
            ]);

        return [$invitation, $token];
    }

    /**
     * @return array{0: User, 1: Workspace}
     */
    private function member(string $roleKey): array
    {
        $user = User::factory()->create();
        $workspace = Workspace::factory()->create();
        $role = Role::query()->where('key', $roleKey)->firstOrFail();

        WorkspaceMember::factory()
            ->for($workspace)
            ->for($user)
            ->for($role)
            ->create(['status' => MemberStatus::Active]);

        return [$user, $workspace];
    }
}
