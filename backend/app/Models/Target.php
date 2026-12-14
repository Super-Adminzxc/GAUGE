<?php

namespace App\Models;

use App\Enums\TargetAuthorizationStatus;
use Database\Factories\TargetFactory;
use Illuminate\Database\Eloquent\Attributes\Fillable;
use Illuminate\Database\Eloquent\Concerns\HasUlids;
use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;
use Illuminate\Database\Eloquent\SoftDeletes;
use InvalidArgumentException;

#[Fillable(['workspace_id', 'assessment_id', 'client_id', 'name', 'url', 'domain', 'authorization_reference', 'authorization_status', 'authorized_ports', 'is_primary', 'valid_from', 'valid_until', 'created_by'])]
class Target extends Model
{
    /** @use HasFactory<TargetFactory> */
    use HasFactory, HasUlids, SoftDeletes;

    /**
     * Get the attributes that should be cast.
     *
     * @return array<string, string>
     */
    protected function casts(): array
    {
        return [
            'authorization_status' => TargetAuthorizationStatus::class,
            'authorized_ports' => 'array',
            'is_primary' => 'boolean',
            'valid_from' => 'date',
            'valid_until' => 'date',
            'deleted_at' => 'datetime',
        ];
    }

    protected static function booted(): void
    {
        static::saving(function (Target $target): void {
            if ($target->valid_from === null || $target->valid_until === null) {
                return;
            }

            if ($target->valid_until->lt($target->valid_from)) {
                throw new InvalidArgumentException('The target valid_until date must be on or after valid_from.');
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

    public function creator(): BelongsTo
    {
        return $this->belongsTo(User::class, 'created_by');
    }

    public function scopes(): HasMany
    {
        return $this->hasMany(TargetScope::class);
    }

    public function scans(): HasMany
    {
        return $this->hasMany(Scan::class);
    }

    public function findings(): HasMany
    {
        return $this->hasMany(Finding::class);
    }
}
