<?php

namespace App\Models;

use App\Enums\ScanArtifactKind;
use Database\Factories\ScanArtifactFactory;
use Illuminate\Database\Eloquent\Attributes\Fillable;
use Illuminate\Database\Eloquent\Concerns\HasUlids;
use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

#[Fillable(['scan_id', 'kind', 'disk', 'path', 'mime_type', 'bytes', 'sha256', 'content'])]
class ScanArtifact extends Model
{
    /** @use HasFactory<ScanArtifactFactory> */
    use HasFactory, HasUlids;

    public const UPDATED_AT = null;

    /**
     * Get the attributes that should be cast.
     *
     * @return array<string, string>
     */
    protected function casts(): array
    {
        return [
            'kind' => ScanArtifactKind::class,
            'bytes' => 'integer',
            'created_at' => 'datetime',
        ];
    }

    public function scan(): BelongsTo
    {
        return $this->belongsTo(Scan::class);
    }
}
