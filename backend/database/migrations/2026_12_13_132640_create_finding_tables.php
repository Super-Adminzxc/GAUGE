<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('findings', function (Blueprint $table): void {
            $table->ulid('id')->primary();
            $table->foreignUlid('workspace_id')->constrained('workspaces')->cascadeOnDelete();
            $table->foreignUlid('assessment_id')->constrained('assessments')->cascadeOnDelete();
            $table->foreignUlid('scan_id')->nullable()->constrained('scans')->nullOnDelete();
            $table->foreignUlid('target_id')->nullable()->constrained('targets')->nullOnDelete();
            $table->string('reference');
            $table->string('title');
            $table->string('severity');
            $table->string('status')->default('pending');
            $table->string('source');
            $table->string('source_key')->nullable();
            $table->string('endpoint', 2048);
            $table->string('method')->nullable();
            $table->string('url', 2048)->nullable();
            $table->string('param')->nullable();
            $table->text('description')->nullable();
            $table->string('confidence')->nullable();
            $table->longText('evidence')->nullable();
            $table->text('reference_text')->nullable();
            $table->text('impact')->nullable();
            $table->text('suggested_fix')->nullable();
            $table->string('plugin_id')->nullable();
            $table->string('cwe_id')->nullable();
            $table->decimal('cvss_score', 3, 1)->nullable();
            $table->date('found_at');
            $table->foreignUlid('created_by')->nullable()->constrained('users')->nullOnDelete();
            $table->foreignUlid('verified_by')->nullable()->constrained('users')->nullOnDelete();
            $table->timestamp('verified_at')->nullable();
            $table->text('verdict_note')->nullable();
            $table->timestamps();
            $table->softDeletes();

            $table->unique(['assessment_id', 'reference']);
            $table->unique(['assessment_id', 'source', 'source_key']);
            $table->index(['assessment_id', 'status', 'severity']);
            $table->index(['workspace_id', 'severity', 'status']);
            $table->index('scan_id');
        });

        Schema::create('finding_verdicts', function (Blueprint $table): void {
            $table->ulid('id')->primary();
            $table->foreignUlid('finding_id')->constrained('findings')->cascadeOnDelete();
            $table->foreignUlid('user_id')->nullable()->constrained('users')->nullOnDelete();
            $table->string('decision');
            $table->text('note')->nullable();
            $table->timestamp('decided_at')->nullable();
            $table->timestamp('created_at')->useCurrent();

            $table->index(['finding_id', 'decided_at']);
        });

        Schema::create('remediations', function (Blueprint $table): void {
            $table->ulid('id')->primary();
            $table->foreignUlid('finding_id')->unique()->constrained('findings')->cascadeOnDelete();
            $table->foreignUlid('owner_user_id')->nullable()->constrained('users')->nullOnDelete();
            $table->string('owner_name')->nullable();
            $table->date('due_date')->nullable();
            $table->string('status')->default('open');
            $table->text('retest_note')->nullable();
            $table->foreignUlid('fixed_by')->nullable()->constrained('users')->nullOnDelete();
            $table->timestamp('fixed_at')->nullable();
            $table->timestamps();
        });

        Schema::create('ai_analyses', function (Blueprint $table): void {
            $table->ulid('id')->primary();
            $table->foreignUlid('finding_id')->constrained('findings')->cascadeOnDelete();
            $table->string('kind');
            $table->string('provider');
            $table->string('model');
            $table->string('prompt_version')->nullable();
            $table->char('input_hash', 64)->nullable();
            $table->json('payload');
            $table->text('limitations')->nullable();
            $table->string('priority')->nullable();
            $table->text('priority_reason')->nullable();
            $table->string('status')->default('succeeded');
            $table->text('error_message')->nullable();
            $table->unsignedInteger('tokens_input')->nullable();
            $table->unsignedInteger('tokens_output')->nullable();
            $table->foreignUlid('generated_by')->nullable()->constrained('users')->nullOnDelete();
            $table->timestamp('generated_at')->nullable();
            $table->boolean('is_verified')->default(false);
            $table->timestamp('created_at')->useCurrent();

            $table->index(['finding_id', 'kind', 'generated_at']);
        });

        if (DB::getDriverName() === 'mysql') {
            DB::statement('ALTER TABLE findings ADD CONSTRAINT chk_findings_cvss_range CHECK (cvss_score IS NULL OR (cvss_score >= 0 AND cvss_score <= 10))');
            DB::statement("ALTER TABLE finding_verdicts ADD CONSTRAINT chk_finding_verdicts_rejected_note CHECK (decision <> 'rejected' OR (note IS NOT NULL AND CHAR_LENGTH(TRIM(note)) > 0))");
            DB::statement("ALTER TABLE remediations ADD CONSTRAINT chk_remediations_fixed_requirements CHECK (status <> 'fixed' OR (retest_note IS NOT NULL AND CHAR_LENGTH(TRIM(retest_note)) > 0 AND fixed_at IS NOT NULL))");
        }
    }

    public function down(): void
    {
        Schema::dropIfExists('ai_analyses');
        Schema::dropIfExists('remediations');
        Schema::dropIfExists('finding_verdicts');
        Schema::dropIfExists('findings');
    }
};
