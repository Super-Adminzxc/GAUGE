<?php

namespace App\Models;

use App\Enums\ReconKind;
use Database\Factories\ReconEntryFactory;
use Illuminate\Database\Eloquent\Attributes\Fillable;
use Illuminate\Database\Eloquent\Concerns\HasUlids;
use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

#[Fillable(['assessment_id', 'client_id', 'scan_id', 'kind', 'host', 'port', 'protocol', 'state', 'service', 'product', 'version', 'value', 'source', 'collected_at'])]
class ReconEntry extends Model
{
    /** @use HasFactory<ReconEntryFactory> */
    use HasFactory, HasUlids;

    /**
     * Get the attributes that should be cast.
     *
     * @return array<string, string>
     */
    protected function casts(): array
    {
        return [
            'kind' => ReconKind::class,
            'collected_at' => 'datetime',
        ];
    }

    public function assessment(): BelongsTo
    {
        return $this->belongsTo(Assessment::class);
    }

    public function scan(): BelongsTo
    {
        return $this->belongsTo(Scan::class);
    }
}
