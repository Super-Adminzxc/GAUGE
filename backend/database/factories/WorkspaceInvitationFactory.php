<?php

namespace Database\Factories;

use App\Models\Role;
use App\Models\User;
use App\Models\Workspace;
use App\Models\WorkspaceInvitation;
use Illuminate\Database\Eloquent\Factories\Factory;
use Illuminate\Support\Str;

/**
 * @extends Factory<WorkspaceInvitation>
 */
class WorkspaceInvitationFactory extends Factory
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
            'email' => fake()->unique()->safeEmail(),
            'role_id' => Role::factory(),
            'token_hash' => hash('sha256', Str::random(40)),
            'invited_by' => User::factory(),
            'expires_at' => now()->addWeek(),
            'accepted_at' => null,
            'accepted_by' => null,
        ];
    }
}
