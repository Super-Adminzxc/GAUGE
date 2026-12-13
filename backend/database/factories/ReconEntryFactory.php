<?php

namespace Database\Factories;

use App\Enums\ReconKind;
use App\Models\Assessment;
use App\Models\ReconEntry;
use Illuminate\Database\Eloquent\Factories\Factory;

/**
 * @extends Factory<ReconEntry>
 */
class ReconEntryFactory extends Factory
{
    /**
     * Define the model's default state.
     *
     * @return array<string, mixed>
     */
    public function definition(): array
    {
        $host = fake()->domainName();

        return [
            'assessment_id' => Assessment::factory(),
            'scan_id' => null,
            'kind' => ReconKind::Host,
            'host' => $host,
            'port' => null,
            'protocol' => null,
            'state' => null,
            'service' => null,
            'product' => null,
            'version' => null,
            'value' => $host,
            'source' => 'nmap',
            'collected_at' => now(),
        ];
    }

    public function port(): static
    {
        return $this->state(fn (array $attributes) => [
            'kind' => ReconKind::Port,
            'port' => '443',
            'protocol' => 'tcp',
            'state' => 'open',
            'service' => 'https',
            'value' => '443/tcp open https',
        ]);
    }
}
