<?php

namespace Database\Factories;

use App\Enums\ScanArtifactKind;
use App\Models\Scan;
use App\Models\ScanArtifact;
use Illuminate\Database\Eloquent\Factories\Factory;
use Illuminate\Support\Str;

/**
 * @extends Factory<ScanArtifact>
 */
class ScanArtifactFactory extends Factory
{
    /**
     * Define the model's default state.
     *
     * @return array<string, mixed>
     */
    public function definition(): array
    {
        $content = '{}';

        return [
            'scan_id' => Scan::factory(),
            'kind' => ScanArtifactKind::Report,
            'disk' => 'local',
            'path' => 'scans/'.Str::ulid().'/report.json',
            'mime_type' => 'application/json',
            'bytes' => strlen($content),
            'sha256' => hash('sha256', $content),
            'content' => $content,
        ];
    }
}
