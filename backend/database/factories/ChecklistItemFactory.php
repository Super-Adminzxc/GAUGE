<?php

namespace Database\Factories;

use App\Enums\ChecklistItemStatus;
use App\Models\Checklist;
use App\Models\ChecklistItem;
use Illuminate\Database\Eloquent\Factories\Factory;

/**
 * @extends Factory<ChecklistItem>
 */
class ChecklistItemFactory extends Factory
{
    /**
     * Define the model's default state.
     *
     * @return array<string, mixed>
     */
    public function definition(): array
    {
        return [
            'checklist_id' => Checklist::factory(),
            'label' => fake()->sentence(4),
            'status' => ChecklistItemStatus::NotTested,
            'note' => null,
            'position' => 0,
            'updated_by' => null,
        ];
    }
}
