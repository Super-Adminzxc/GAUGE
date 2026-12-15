<?php

namespace Database\Factories;

use App\Models\Setting;
use App\Models\Workspace;
use Illuminate\Database\Eloquent\Factories\Factory;
use Illuminate\Support\Str;

/**
 * @extends Factory<Setting>
 */
class SettingFactory extends Factory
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
            'group' => 'general',
            'key' => fake()->unique()->slug(2),
            'value' => Str::random(16),
            'is_encrypted' => false,
            'updated_by' => null,
        ];
    }
}
