<?php

namespace App\Models;

use App\Enums\FindingSeverity;
use App\Enums\FindingSource;
use App\Enums\FindingStatus;
use Database\Factories\FindingFactory;
use Illuminate\Database\Eloquent\Attributes\Fillable;
use Illuminate\Database\Eloquent\Concerns\HasUlids;
use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;
use Illuminate\Database\Eloquent\Relations\HasOne;
use Illuminate\Database\Eloquent\SoftDeletes;
use InvalidArgumentException;

#[Fillable(['workspace_id', 'assessment_id', 'client_id', 'scan_id', 'target_id', 'reference', 'title', 'severity', 'status', 'source', 'source_key', 'endpoint', 'method', 'url', 'param', 'description', 'confidence', 'evidence', 'reference_text', 'impact', 'suggested_fix', 'ai_text', 'plugin_id', 'cwe_id', 'cvss_score', 'found_at', 'created_by', 'verified_by', 'verified_at', 'verdict_note'])]
class Finding extends Model
{
    /** @use HasFactory<FindingFactory> */
    use HasFactory, HasUlids, SoftDeletes;

    /**
     * Get the attributes that should be cast.
     *
     * @return array<string, string>
     */
    protected function casts(): array
    {
        return [
            'severity' => FindingSeverity::class,
            'status' => FindingStatus::class,
            'source' => FindingSource::class,
            'cvss_score' => 'decimal:1',
            'found_at' => 'date',
            'verified_at' => 'datetime',
            'deleted_at' => 'datetime',
        ];
    }

    protected static function booted(): void
    {
        static::saving(function (Finding $finding): void {
            if ($finding->cvss_score === null) {
                return;
            }

            if ($finding->cvss_score < 0 || $finding->cvss_score > 10) {
                throw new InvalidArgumentException('The finding CVSS score must be between 0 and 10.');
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

    public function scan(): BelongsTo
    {
        return $this->belongsTo(Scan::class);
    }

    public function target(): BelongsTo
    {
        return $this->belongsTo(Target::class);
    }

    public function creator(): BelongsTo
    {
        return $this->belongsTo(User::class, 'created_by');
    }

    public function verifier(): BelongsTo
    {
        return $this->belongsTo(User::class, 'verified_by');
    }

    public function verdicts(): HasMany
    {
        return $this->hasMany(FindingVerdict::class);
    }

    public function remediation(): HasOne
    {
        return $this->hasOne(Remediation::class);
    }

    public function aiAnalyses(): HasMany
    {
        return $this->hasMany(AiAnalysis::class);
    }
}
