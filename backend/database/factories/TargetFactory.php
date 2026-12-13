<?php

namespace Database\Factories;

use App\Enums\TargetAuthorizationStatus;
use App\Models\Assessment;
use App\Models\Target;
use App\Models\User;
use App\Models\Workspace;
use Illuminate\Database\Eloquent\Factories\Factory;

/**
 * @extends Factory<Target>
 */
class TargetFactory extends Factory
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
            'assessment_id' => Assessment::factory(),
            'name' => fake()->domainName(),
            'url' => 'https://'.fake()->domainName(),
            'domain' => fake()->domainName(),
            'authorization_reference' => 'AUTH-'.fake()->unique()->numerify('####'),
            'authorization_status' => TargetAuthorizationStatus::Authorized,
            'authorized_ports' => ['443'],
            'is_primary' => true,
            'valid_from' => now()->subDay()->toDateString(),
            'valid_until' => now()->addMonth()->toDateString(),
            'created_by' => User::factory(),
        ];
    }

    public function expired(): static
    {
        return $this->state(fn (array $attributes) => [
            'authorization_status' => TargetAuthorizationStatus::Expired,
            'valid_until' => now()->subDay()->toDateString(),
        ]);
    }
}
