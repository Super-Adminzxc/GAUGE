<?php

namespace Database\Factories;

use App\Enums\TargetScopeKind;
use App\Models\Target;
use App\Models\TargetScope;
use Illuminate\Database\Eloquent\Factories\Factory;

/**
 * @extends Factory<TargetScope>
 */
class TargetScopeFactory extends Factory
{
    /**
     * Define the model's default state.
     *
     * @return array<string, mixed>
     */
    public function definition(): array
    {
        return [
            'target_id' => Target::factory(),
            'kind' => TargetScopeKind::Ip,
            'value' => fake()->ipv4(),
            'is_exclusion' => false,
            'note' => null,
        ];
    }

    public function exclusion(): static
    {
        return $this->state(fn (array $attributes) => [
            'is_exclusion' => true,
        ]);
    }
}
