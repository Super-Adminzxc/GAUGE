<?php

namespace App\Models;

use App\Enums\VerdictDecision;
use Database\Factories\FindingVerdictFactory;
use Illuminate\Database\Eloquent\Attributes\Fillable;
use Illuminate\Database\Eloquent\Concerns\HasUlids;
use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use InvalidArgumentException;

#[Fillable(['finding_id', 'user_id', 'decision', 'note', 'decided_at'])]
class FindingVerdict extends Model
{
    /** @use HasFactory<FindingVerdictFactory> */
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
            'decision' => VerdictDecision::class,
            'decided_at' => 'datetime',
            'created_at' => 'datetime',
        ];
    }

    protected static function booted(): void
    {
        static::saving(function (FindingVerdict $verdict): void {
            if ($verdict->decision === VerdictDecision::Rejected && trim((string) $verdict->note) === '') {
                throw new InvalidArgumentException('A rejected verdict requires a note.');
            }
        });
    }

    public function finding(): BelongsTo
    {
        return $this->belongsTo(Finding::class);
    }

    public function user(): BelongsTo
    {
        return $this->belongsTo(User::class);
    }
}
