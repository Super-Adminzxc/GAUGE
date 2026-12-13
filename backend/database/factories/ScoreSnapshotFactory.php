<?php

namespace Database\Factories;

use App\Enums\ScoreSnapshotReason;
use App\Models\Assessment;
use App\Models\ScoreSnapshot;
use Illuminate\Database\Eloquent\Factories\Factory;

/**
 * @extends Factory<ScoreSnapshot>
 */
class ScoreSnapshotFactory extends Factory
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
            'score' => 100,
            'reason' => ScoreSnapshotReason::VerdictChanged,
            'trigger_finding_id' => null,
            'recorded_by' => null,
            'recorded_at' => now(),
        ];
    }
}
