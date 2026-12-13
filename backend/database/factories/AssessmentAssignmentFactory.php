<?php

namespace Database\Factories;

use App\Models\Assessment;
use App\Models\AssessmentAssignment;
use App\Models\Role;
use App\Models\User;
use Illuminate\Database\Eloquent\Factories\Factory;

/**
 * @extends Factory<AssessmentAssignment>
 */
class AssessmentAssignmentFactory extends Factory
{
    /**
     * Define the model's default state.
     *
     * @return array<string, mixed>
     */
    public function definition(): array
    {
        return [
            'assessment_id' => Assessment::factory(),
            'user_id' => User::factory(),
            'role_id' => Role::factory(),
            'assigned_by' => null,
        ];
    }
}
