<?php

namespace App\Models;

use App\Enums\ScoreSnapshotReason;
use Database\Factories\ScoreSnapshotFactory;
use Illuminate\Database\Eloquent\Attributes\Fillable;
use Illuminate\Database\Eloquent\Concerns\HasUlids;
use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use InvalidArgumentException;

#[Fillable(['assessment_id', 'client_id', 'score', 'reason', 'trigger_finding_id', 'recorded_by', 'recorded_at'])]
class ScoreSnapshot extends Model
{
    /** @use HasFactory<ScoreSnapshotFactory> */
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
            'score' => 'integer',
            'reason' => ScoreSnapshotReason::class,
            'recorded_at' => 'datetime',
            'created_at' => 'datetime',
        ];
    }

    protected static function booted(): void
    {
        static::saving(function (ScoreSnapshot $snapshot): void {
            if ($snapshot->score < 0 || $snapshot->score > 100) {
                throw new InvalidArgumentException('The score snapshot must be between 0 and 100.');
            }
        });
    }

    public function assessment(): BelongsTo
    {
        return $this->belongsTo(Assessment::class);
    }

    public function triggerFinding(): BelongsTo
    {
        return $this->belongsTo(Finding::class, 'trigger_finding_id');
    }

    public function recorder(): BelongsTo
    {
        return $this->belongsTo(User::class, 'recorded_by');
    }
}
