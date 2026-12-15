<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('score_snapshots', function (Blueprint $table): void {
            $table->ulid('id')->primary();
            $table->foreignUlid('assessment_id')->constrained('assessments')->cascadeOnDelete();
            $table->unsignedSmallInteger('score');
            $table->string('reason');
            $table->foreignUlid('trigger_finding_id')->nullable()->constrained('findings')->nullOnDelete();
            $table->foreignUlid('recorded_by')->nullable()->constrained('users')->nullOnDelete();
            $table->timestamp('recorded_at')->nullable();
            $table->timestamp('created_at')->useCurrent();

            $table->index(['assessment_id', 'recorded_at']);
        });

        Schema::create('reports', function (Blueprint $table): void {
            $table->ulid('id')->primary();
            $table->foreignUlid('workspace_id')->constrained('workspaces')->cascadeOnDelete();
            $table->foreignUlid('assessment_id')->constrained('assessments')->cascadeOnDelete();
            $table->string('title');
            $table->json('sections');
            $table->string('format')->default('json');
            $table->string('status')->default('draft');
            $table->json('payload')->nullable();
            $table->string('file_disk')->nullable();
            $table->string('file_path')->nullable();
            $table->char('file_sha256', 64)->nullable();
            $table->foreignUlid('generated_by')->nullable()->constrained('users')->nullOnDelete();
            $table->timestamp('generated_at')->nullable();
            $table->timestamps();

            $table->index(['assessment_id', 'generated_at']);
        });

        Schema::create('activity_logs', function (Blueprint $table): void {
            $table->ulid('id')->primary();
            $table->foreignUlid('workspace_id')->nullable()->constrained('workspaces')->nullOnDelete();
            $table->foreignUlid('actor_id')->nullable()->constrained('users')->nullOnDelete();
            $table->string('action');
            $table->string('subject_type')->nullable();
            $table->ulid('subject_id')->nullable();
            $table->string('description');
            $table->json('properties')->nullable();
            $table->string('ip_address', 45)->nullable();
            $table->text('user_agent')->nullable();
            $table->timestamp('created_at')->useCurrent();

            $table->index(['workspace_id', 'created_at']);
            $table->index(['subject_type', 'subject_id']);
            $table->index(['actor_id', 'created_at']);
        });

        Schema::create('settings', function (Blueprint $table): void {
            $table->ulid('id')->primary();
            $table->foreignUlid('workspace_id')->nullable()->constrained('workspaces')->nullOnDelete();
            $table->string('group');
            $table->string('key');
            $table->text('value')->nullable();
            $table->boolean('is_encrypted')->default(false);
            $table->foreignUlid('updated_by')->nullable()->constrained('users')->nullOnDelete();
            $table->timestamps();

            $table->unique(['workspace_id', 'group', 'key']);
        });

        Schema::create('integrations', function (Blueprint $table): void {
            $table->ulid('id')->primary();
            $table->foreignUlid('workspace_id')->constrained('workspaces')->cascadeOnDelete();
            $table->string('provider');
            $table->boolean('enabled')->default(false);
            $table->json('config')->nullable();
            $table->string('status')->default('unknown');
            $table->timestamp('last_checked_at')->nullable();
            $table->timestamps();

            $table->unique(['workspace_id', 'provider']);
        });

        if (DB::getDriverName() === 'mysql') {
            DB::statement('ALTER TABLE score_snapshots ADD CONSTRAINT chk_score_snapshots_range CHECK (score BETWEEN 0 AND 100)');
        }
    }

    public function down(): void
    {
        Schema::dropIfExists('integrations');
        Schema::dropIfExists('settings');
        Schema::dropIfExists('activity_logs');
        Schema::dropIfExists('reports');
        Schema::dropIfExists('score_snapshots');
    }
};
