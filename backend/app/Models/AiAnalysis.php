<?php

namespace App\Models;

use App\Enums\AiAnalysisKind;
use App\Enums\AiAnalysisStatus;
use Database\Factories\AiAnalysisFactory;
use Illuminate\Database\Eloquent\Attributes\Fillable;
use Illuminate\Database\Eloquent\Concerns\HasUlids;
use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

#[Fillable(['finding_id', 'kind', 'provider', 'model', 'prompt_version', 'input_hash', 'payload', 'limitations', 'priority', 'priority_reason', 'status', 'error_message', 'tokens_input', 'tokens_output', 'generated_by', 'generated_at', 'is_verified'])]
class AiAnalysis extends Model
{
    /** @use HasFactory<AiAnalysisFactory> */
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
            'kind' => AiAnalysisKind::class,
            'status' => AiAnalysisStatus::class,
            'payload' => 'array',
            'tokens_input' => 'integer',
            'tokens_output' => 'integer',
            'generated_at' => 'datetime',
            'is_verified' => 'boolean',
            'created_at' => 'datetime',
        ];
    }

    protected static function booted(): void
    {
        static::saving(function (AiAnalysis $analysis): void {
            // AI output is advisory only and can never verify a finding.
            $analysis->is_verified = false;
        });
    }

    public function finding(): BelongsTo
    {
        return $this->belongsTo(Finding::class);
    }

    public function generator(): BelongsTo
    {
        return $this->belongsTo(User::class, 'generated_by');
    }
}
