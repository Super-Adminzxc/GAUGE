<?php

namespace Database\Factories;

use App\Enums\ReportFormat;
use App\Enums\ReportStatus;
use App\Models\Assessment;
use App\Models\Report;
use App\Models\User;
use App\Models\Workspace;
use Illuminate\Database\Eloquent\Factories\Factory;

/**
 * @extends Factory<Report>
 */
class ReportFactory extends Factory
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
            'title' => fake()->sentence(4),
            'sections' => ['summary', 'findings', 'remediation'],
            'format' => ReportFormat::Json,
            'status' => ReportStatus::Draft,
            'payload' => [],
            'file_disk' => null,
            'file_path' => null,
            'file_sha256' => null,
            'generated_by' => User::factory(),
            'generated_at' => now(),
        ];
    }
}
