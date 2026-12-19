<?php

namespace App\Http\Resources;

use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\JsonResource;

/**
 * @mixin array<string, mixed>
 */
class NucleiScanResource extends JsonResource
{
    /**
     * @return array<string, mixed>
     */
    public function toArray(Request $request): array
    {
        $data = $this->resource;
        unset($data['workspace_id']);

        $data['report_url'] = ($data['report_available'] ?? false) && isset($data['id'])
            ? route('nuclei.scans.report', ['id' => $data['id']], false)
            : null;

        return $data;
    }
}
