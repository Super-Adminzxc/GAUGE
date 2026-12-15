<?php

namespace Database\Factories;

use App\Enums\VerdictDecision;
use App\Models\Finding;
use App\Models\FindingVerdict;
use App\Models\User;
use Illuminate\Database\Eloquent\Factories\Factory;

/**
 * @extends Factory<FindingVerdict>
 */
class FindingVerdictFactory extends Factory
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
            'user_id' => User::factory(),
            'decision' => VerdictDecision::Confirmed,
            'note' => null,
            'decided_at' => now(),
        ];
    }

    public function rejected(): static
    {
        return $this->state(fn (array $attributes) => [
            'decision' => VerdictDecision::Rejected,
            'note' => 'Not reproducible.',
        ]);
    }
}
