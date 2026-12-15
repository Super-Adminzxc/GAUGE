<?php

namespace Tests\Feature;

use App\Enums\MemberStatus;
use App\Enums\UserStatus;
use App\Models\AuthEvent;
use App\Models\Role;
use App\Models\User;
use App\Models\Workspace;
use App\Models\WorkspaceMember;
use Database\Seeders\RolePermissionSeeder;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Hash;
use Laravel\Sanctum\Sanctum;
use PHPUnit\Framework\Attributes\Test;
use Tests\TestCase;

class AuthenticationTest extends TestCase
{
    use RefreshDatabase;

    protected function setUp(): void
    {
        parent::setUp();

        $this->seed(RolePermissionSeeder::class);
    }

    #[Test]
    public function login_returns_the_user_memberships_and_effective_permissions(): void
    {
        [$user, $workspace] = $this->member('admin');

        $response = $this->stateful()->postJson('/api/v1/auth/login', [
            'email' => $user->email,
            'password' => 'password',
        ]);

        $response->assertOk()
            ->assertJsonPath('data.user.email', $user->email)
            ->assertJsonPath('data.user.status', UserStatus::Active->value)
            ->assertJsonPath('data.active_workspace.id', $workspace->id)
            ->assertJsonPath('data.active_workspace.role.key', 'admin')
            ->assertJsonPath('data.memberships.0.workspace.id', $workspace->id)
            ->assertJsonPath('data.memberships.0.role.key', 'admin');

        $permissions = $response->json('data.active_workspace.permissions');

        $this->assertContains('findings.verify', $permissions);
        $this->assertContains('members.invite', $permissions);
        $this->assertCount(count(config('rbac.permissions')), $permissions);

        $this->assertNotNull($user->fresh()?->last_login_at);
        $this->assertDatabaseHas('auth_events', [
            'user_id' => $user->id,
            'event' => AuthEvent::LOGIN_SUCCEEDED,
        ]);
    }

    #[Test]
    public function invalid_credentials_are_rejected_and_logged_without_leaking_the_reason(): void
    {
        [$user] = $this->member();

        $this->stateful()->postJson('/api/v1/auth/login', [
            'email' => $user->email,
            'password' => 'wrong-password',
        ])->assertStatus(422)->assertJsonValidationErrors('email');

        $this->stateful()->postJson('/api/v1/auth/login', [
            'email' => 'missing@gauge.test',
            'password' => 'password',
        ])->assertStatus(422);

        $this->assertDatabaseHas('auth_events', [
            'user_id' => $user->id,
            'event' => AuthEvent::LOGIN_FAILED,
        ]);

        $this->assertDatabaseHas('auth_events', [
            'user_id' => null,
            'email' => 'missing@gauge.test',
            'event' => AuthEvent::LOGIN_FAILED,
        ]);
    }

    #[Test]
    public function inactive_and_locked_accounts_cannot_log_in(): void
    {
        [$user] = $this->member();

        $user->forceFill(['status' => UserStatus::Suspended])->save();

        $this->stateful()->postJson('/api/v1/auth/login', [
            'email' => $user->email,
            'password' => 'password',
        ])->assertStatus(422);

        $user->forceFill([
            'status' => UserStatus::Active,
            'locked_until' => now()->addHour(),
        ])->save();

        $this->stateful()->postJson('/api/v1/auth/login', [
            'email' => $user->email,
            'password' => 'password',
        ])->assertStatus(422);
    }

    #[Test]
    public function login_is_rate_limited_per_email_and_ip(): void
    {
        [$user] = $this->member();

        for ($attempt = 0; $attempt < 5; $attempt++) {
            $this->stateful()->postJson('/api/v1/auth/login', [
                'email' => $user->email,
                'password' => 'wrong-password',
            ])->assertStatus(422);
        }

        $this->stateful()->postJson('/api/v1/auth/login', [
            'email' => $user->email,
            'password' => 'password',
        ])->assertStatus(429);
    }

    #[Test]
    public function a_user_can_update_their_display_name(): void
    {
        [$user] = $this->member();

        Sanctum::actingAs($user);

        $this->patchJson('/api/v1/auth/profile', ['name' => 'Renamed Admin'])
            ->assertOk()
            ->assertJsonPath('data.user.name', 'Renamed Admin');

        $this->assertDatabaseHas('users', [
            'id' => $user->id,
            'name' => 'Renamed Admin',
        ]);
    }

    #[Test]
    public function me_requires_authentication(): void
    {
        $this->getJson('/api/v1/auth/me')->assertUnauthorized();
    }

    #[Test]
    public function me_returns_the_active_workspace_permissions_for_the_membership(): void
    {
        [$user, $workspace] = $this->member('viewer');

        Sanctum::actingAs($user);

        $this->getJson('/api/v1/auth/me')
            ->assertOk()
            ->assertJsonPath('data.active_workspace.id', $workspace->id)
            ->assertJsonPath('data.memberships.0.role.key', 'viewer')
            ->assertJsonMissingPath('data.user.password');
    }

    #[Test]
    public function a_suspended_user_is_blocked_from_authenticated_routes(): void
    {
        [$user] = $this->member();

        Sanctum::actingAs($user);
        $user->forceFill(['status' => UserStatus::Deactivated])->save();

        $this->getJson('/api/v1/auth/me')->assertForbidden();
    }

    #[Test]
    public function logout_records_an_event_and_ends_the_session(): void
    {
        [$user] = $this->member();

        Sanctum::actingAs($user);

        $this->postJson('/api/v1/auth/logout')->assertNoContent();

        $this->assertDatabaseHas('auth_events', [
            'user_id' => $user->id,
            'event' => AuthEvent::LOGGED_OUT,
        ]);
    }

    #[Test]
    public function switching_to_a_workspace_without_a_membership_is_rejected(): void
    {
        [$user] = $this->member();
        $foreign = Workspace::factory()->create();

        Sanctum::actingAs($user);

        $this->patchJson('/api/v1/auth/workspace', ['workspace_id' => $foreign->id])
            ->assertStatus(422)
            ->assertJsonValidationErrors('workspace_id');
    }

    /**
     * @return array{0: User, 1: Workspace}
     */
    private function member(string $roleKey = 'admin'): array
    {
        $user = User::factory()->create([
            'email' => $roleKey.'@gauge.test',
            'password' => Hash::make('password'),
        ]);

        $workspace = Workspace::factory()->create(['name' => ucfirst($roleKey).' Workspace']);
        $role = Role::query()->where('key', $roleKey)->firstOrFail();

        WorkspaceMember::factory()
            ->for($workspace)
            ->for($user)
            ->for($role)
            ->create([
                'status' => MemberStatus::Active,
                'joined_at' => now(),
            ]);

        return [$user, $workspace];
    }

    private function stateful(): static
    {
        return $this->withHeader('Origin', 'http://localhost:5173');
    }
}
