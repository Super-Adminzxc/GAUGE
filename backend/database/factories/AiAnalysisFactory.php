<?php

namespace Database\Factories;

use App\Enums\AiAnalysisKind;
use App\Enums\AiAnalysisStatus;
use App\Models\AiAnalysis;
use App\Models\Finding;
use Illuminate\Database\Eloquent\Factories\Factory;

/**
 * @extends Factory<AiAnalysis>
 */
class AiAnalysisFactory extends Factory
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
            'kind' => AiAnalysisKind::Interpretation,
            'provider' => 'gemini',
            'model' => 'gemini-2.0-flash',
            'prompt_version' => 'v1',
            'input_hash' => hash('sha256', fake()->uuid()),
            'payload' => [
                'explanation' => fake()->paragraph(),
                'technical' => fake()->paragraph(),
                'impact' => fake()->sentence(),
                'why_it_matters' => fake()->sentence(),
                'verification_steps' => [fake()->sentence()],
                'limitations' => fake()->sentence(),
            ],
            'limitations' => fake()->sentence(),
            'priority' => 'High',
            'priority_reason' => fake()->sentence(),
            'status' => AiAnalysisStatus::Succeeded,
            'error_message' => null,
            'tokens_input' => 500,
            'tokens_output' => 300,
            'generated_by' => null,
            'generated_at' => now(),
            'is_verified' => false,
        ];
    }
}
