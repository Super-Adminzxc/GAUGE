<?php

namespace Database\Factories;

use App\Models\AuthEvent;
use App\Models\User;
use Illuminate\Database\Eloquent\Factories\Factory;

/**
 * @extends Factory<AuthEvent>
 */
class AuthEventFactory extends Factory
{
    /**
     * Define the model's default state.
     *
     * @return array<string, mixed>
     */
    public function definition(): array
    {
        return [
            'user_id' => User::factory(),
            'email' => fake()->unique()->safeEmail(),
            'event' => AuthEvent::LOGIN_SUCCEEDED,
            'ip_address' => fake()->ipv4(),
            'user_agent' => fake()->userAgent(),
        ];
    }

    public function failed(): static
    {
        return $this->state(fn (array $attributes) => [
            'user_id' => null,
            'event' => AuthEvent::LOGIN_FAILED,
        ]);
    }
}
