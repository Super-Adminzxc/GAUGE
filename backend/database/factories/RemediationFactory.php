<?php

namespace Database\Factories;

use App\Enums\RemediationStatus;
use App\Models\Finding;
use App\Models\Remediation;
use App\Models\User;
use Illuminate\Database\Eloquent\Factories\Factory;

/**
 * @extends Factory<Remediation>
 */
class RemediationFactory extends Factory
{
    /**
     * Define the model's default state.
     *
     * @return array<string, mixed>
     */
    public function definition(): array
    {
        return [
            'finding_id' => Finding::factory(),
            'owner_user_id' => null,
            'owner_name' => fake()->name(),
            'due_date' => now()->addDays(14)->toDateString(),
            'status' => RemediationStatus::Open,
            'retest_note' => null,
            'fixed_by' => null,
            'fixed_at' => null,
        ];
    }

    public function fixed(): static
    {
        return $this->state(fn (array $attributes) => [
            'status' => RemediationStatus::Fixed,
            'retest_note' => 'Retested and no longer reproducible.',
            'fixed_by' => User::factory(),
            'fixed_at' => now(),
        ]);
    }
}
