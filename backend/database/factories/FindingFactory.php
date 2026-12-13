<?php

namespace Database\Factories;

use App\Enums\FindingSeverity;
use App\Enums\FindingSource;
use App\Enums\FindingStatus;
use App\Models\Assessment;
use App\Models\Finding;
use App\Models\User;
use App\Models\Workspace;
use Illuminate\Database\Eloquent\Factories\Factory;

/**
 * @extends Factory<Finding>
 */
class FindingFactory extends Factory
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
            'scan_id' => null,
            'target_id' => null,
            'reference' => 'F-'.fake()->unique()->numerify('###'),
            'title' => fake()->sentence(5),
            'severity' => FindingSeverity::High,
            'status' => FindingStatus::Pending,
            'source' => FindingSource::Assessor,
            'source_key' => null,
            'endpoint' => 'GET /',
            'method' => 'GET',
            'url' => null,
            'param' => null,
            'description' => fake()->paragraph(),
            'confidence' => null,
            'evidence' => fake()->paragraph(),
            'reference_text' => null,
            'impact' => fake()->sentence(),
            'suggested_fix' => fake()->sentence(),
            'plugin_id' => null,
            'cwe_id' => null,
            'cvss_score' => null,
            'found_at' => now()->toDateString(),
            'created_by' => User::factory(),
            'verified_by' => null,
            'verified_at' => null,
            'verdict_note' => null,
        ];
    }

    public function confirmed(): static
    {
        return $this->state(fn (array $attributes) => [
            'status' => FindingStatus::Confirmed,
            'verified_at' => now(),
        ]);
    }

    public function rejected(): static
    {
        return $this->state(fn (array $attributes) => [
            'status' => FindingStatus::Rejected,
            'verified_at' => now(),
            'verdict_note' => 'Not reproducible.',
        ]);
    }
}
