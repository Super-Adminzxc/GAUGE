<?php

namespace Database\Factories;

use App\Enums\MemberStatus;
use App\Models\Role;
use App\Models\User;
use App\Models\Workspace;
use App\Models\WorkspaceMember;
use Illuminate\Database\Eloquent\Factories\Factory;

/**
 * @extends Factory<WorkspaceMember>
 */
class WorkspaceMemberFactory extends Factory
{
    /**
     * Define the model's default state.
     *
     * @return array<string, mixed>
     */
    public function definition(): array
    {
        return [
            'workspace_id' => Workspace::factory(),
            'user_id' => User::factory(),
            'role_id' => Role::factory(),
            'status' => MemberStatus::Active,
            'invited_by' => null,
            'invited_at' => now(),
            'joined_at' => now(),
            'last_seen_at' => now(),
        ];
    }

    public function invited(): static
    {
        return $this->state(fn (array $attributes) => [
            'status' => MemberStatus::Invited,
            'joined_at' => null,
            'last_seen_at' => null,
        ]);
    }
}
