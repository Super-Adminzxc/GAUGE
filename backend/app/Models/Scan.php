<?php

namespace App\Models;

use App\Enums\ScanOrigin;
use App\Enums\ScanProfile;
use App\Enums\ScanStatus;
use App\Enums\ScanTool;
use Database\Factories\ScanFactory;
use Illuminate\Database\Eloquent\Attributes\Fillable;
use Illuminate\Database\Eloquent\Concerns\HasUlids;
use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;
use Illuminate\Database\Eloquent\SoftDeletes;
use InvalidArgumentException;

#[Fillable(['workspace_id', 'assessment_id', 'client_id', 'target_id', 'target_name', 'initiated_by', 'tool', 'profile', 'origin', 'status', 'source_file', 'started_at', 'finished_at', 'duration_ms', 'alert_count', 'finding_count', 'host_count', 'open_port_count', 'error_message', 'request_payload', 'authorization_confirmed_at', 'authorization_confirmed_by'])]
class Scan extends Model
{
    /** @use HasFactory<ScanFactory> */
    use HasFactory, HasUlids, SoftDeletes;

    /**
     * Get the attributes that should be cast.
     *
     * @return array<string, string>
     */
    protected function casts(): array
    {
        return [
            'tool' => ScanTool::class,
            'profile' => ScanProfile::class,
            'origin' => ScanOrigin::class,
            'status' => ScanStatus::class,
            'started_at' => 'datetime',
            'finished_at' => 'datetime',
            'duration_ms' => 'integer',
            'alert_count' => 'integer',
            'finding_count' => 'integer',
            'host_count' => 'integer',
            'open_port_count' => 'integer',
            'request_payload' => 'array',
            'authorization_confirmed_at' => 'datetime',
            'deleted_at' => 'datetime',
        ];
    }

    protected static function booted(): void
    {
        static::saving(function (Scan $scan): void {
            if ($scan->started_at === null || $scan->finished_at === null) {
                return;
            }

            if ($scan->finished_at->lt($scan->started_at)) {
                throw new InvalidArgumentException('The scan finished_at time must be on or after started_at.');
            }
        });
    }

    public function workspace(): BelongsTo
    {
        return $this->belongsTo(Workspace::class);
    }

    public function assessment(): BelongsTo
    {
        return $this->belongsTo(Assessment::class);
    }

    public function target(): BelongsTo
    {
        return $this->belongsTo(Target::class);
    }

    public function initiator(): BelongsTo
    {
        return $this->belongsTo(User::class, 'initiated_by');
    }

    public function authorizationConfirmer(): BelongsTo
    {
        return $this->belongsTo(User::class, 'authorization_confirmed_by');
    }

    public function artifacts(): HasMany
    {
        return $this->hasMany(ScanArtifact::class);
    }

    public function reconEntries(): HasMany
    {
        return $this->hasMany(ReconEntry::class);
    }

    public function findings(): HasMany
    {
        return $this->hasMany(Finding::class);
    }
}
