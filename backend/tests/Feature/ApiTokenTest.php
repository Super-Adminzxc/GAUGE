<?php

namespace Tests\Feature;

use App\Enums\MemberStatus;
use App\Models\Role;
use App\Models\User;
use App\Models\Workspace;
use App\Models\WorkspaceMember;
use Database\Seeders\RolePermissionSeeder;
use Illuminate\Foundation\Testing\RefreshDatabase;
use PHPUnit\Framework\Attributes\Test;
use Tests\TestCase;

class ApiTokenTest extends TestCase
{
    use RefreshDatabase;

    #[Test]
    public function a_personal_access_token_can_authenticate_api_clients(): void
    {
        $this->seed(RolePermissionSeeder::class);

        $user = User::factory()->create();
        $workspace = Workspace::factory()->create();
        $role = Role::query()->where('key', 'assessor')->firstOrFail();

        WorkspaceMember::factory()
            ->for($workspace)
            ->for($user)
            ->for($role)
            ->create(['status' => MemberStatus::Active]);

        $token = $user->createToken('cli')->plainTextToken;

        $this->withHeader('Authorization', 'Bearer '.$token)
            ->getJson('/api/v1/auth/me')
            ->assertOk()
            ->assertJsonPath('data.user.id', $user->id)
            ->assertJsonPath('data.active_workspace.id', $workspace->id)
            ->assertJsonMissingPath('data.user.password');

        $this->assertDatabaseCount('personal_access_tokens', 1);
    }
}
