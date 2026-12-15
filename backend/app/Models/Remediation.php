<?php

namespace App\Models;

use App\Enums\RemediationStatus;
use Database\Factories\RemediationFactory;
use Illuminate\Database\Eloquent\Attributes\Fillable;
use Illuminate\Database\Eloquent\Concerns\HasUlids;
use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use InvalidArgumentException;

#[Fillable(['finding_id', 'owner_user_id', 'owner_name', 'due_date', 'status', 'retest_note', 'fixed_by', 'fixed_at'])]
class Remediation extends Model
{
    /** @use HasFactory<RemediationFactory> */
    use HasFactory, HasUlids;

    /**
     * Get the attributes that should be cast.
     *
     * @return array<string, string>
     */
    protected function casts(): array
    {
        return [
            'status' => RemediationStatus::class,
            'due_date' => 'date',
            'fixed_at' => 'datetime',
        ];
    }

    protected static function booted(): void
    {
        static::saving(function (Remediation $remediation): void {
            if ($remediation->status !== RemediationStatus::Fixed) {
                return;
            }

            if (trim((string) $remediation->retest_note) === '' || $remediation->fixed_at === null) {
                throw new InvalidArgumentException('Marking a remediation Fixed requires a retest note and a fixed_at timestamp.');
            }
        });
    }

    public function finding(): BelongsTo
    {
        return $this->belongsTo(Finding::class);
    }

    public function owner(): BelongsTo
    {
        return $this->belongsTo(User::class, 'owner_user_id');
    }

    public function fixer(): BelongsTo
    {
        return $this->belongsTo(User::class, 'fixed_by');
    }
}
