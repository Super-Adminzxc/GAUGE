<?php

namespace Database\Factories;

use App\Enums\AssessmentStatus;
use App\Models\Assessment;
use App\Models\User;
use App\Models\Workspace;
use Illuminate\Database\Eloquent\Factories\Factory;

/**
 * @extends Factory<Assessment>
 */
class AssessmentFactory extends Factory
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
            'reference' => 'A-'.fake()->unique()->numerify('###'),
            'name' => fake()->sentence(3),
            'status' => AssessmentStatus::Draft,
            'lead_user_id' => User::factory(),
            'period_start' => now()->subWeek()->toDateString(),
            'period_end' => now()->addMonth()->toDateString(),
            'created_by' => User::factory(),
        ];
    }
}
