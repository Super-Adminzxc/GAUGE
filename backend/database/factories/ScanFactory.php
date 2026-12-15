<?php

namespace Database\Factories;

use App\Enums\ScanOrigin;
use App\Enums\ScanProfile;
use App\Enums\ScanStatus;
use App\Enums\ScanTool;
use App\Models\Assessment;
use App\Models\Scan;
use App\Models\Target;
use App\Models\User;
use App\Models\Workspace;
use Illuminate\Database\Eloquent\Factories\Factory;

/**
 * @extends Factory<Scan>
 */
class ScanFactory extends Factory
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
            'target_id' => Target::factory(),
            'initiated_by' => User::factory(),
            'tool' => ScanTool::Zap,
            'profile' => ScanProfile::Baseline,
            'origin' => ScanOrigin::Live,
            'status' => ScanStatus::Completed,
            'source_file' => null,
            'started_at' => now()->subMinutes(5),
            'finished_at' => now(),
            'duration_ms' => 300000,
            'alert_count' => 0,
            'finding_count' => 0,
            'host_count' => 0,
            'open_port_count' => 0,
            'error_message' => null,
            'request_payload' => [],
            'authorization_confirmed_at' => now(),
            'authorization_confirmed_by' => User::factory(),
        ];
    }
}
