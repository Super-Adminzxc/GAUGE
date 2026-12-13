<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('assessments', function (Blueprint $table): void {
            $table->ulid('id')->primary();
            $table->foreignUlid('workspace_id')->constrained('workspaces')->cascadeOnDelete();
            $table->string('reference');
            $table->string('name');
            $table->string('status')->default('draft');
            $table->foreignUlid('lead_user_id')->nullable()->constrained('users')->nullOnDelete();
            $table->date('period_start')->nullable();
            $table->date('period_end')->nullable();
            $table->foreignUlid('created_by')->nullable()->constrained('users')->nullOnDelete();
            $table->timestamps();
            $table->softDeletes();

            $table->unique(['workspace_id', 'reference']);
            $table->index(['workspace_id', 'status', 'created_at']);
        });

        Schema::create('assessment_assignments', function (Blueprint $table): void {
            $table->ulid('id')->primary();
            $table->foreignUlid('assessment_id')->constrained('assessments')->cascadeOnDelete();
            $table->foreignUlid('user_id')->constrained('users')->cascadeOnDelete();
            $table->foreignUlid('role_id')->constrained('roles')->restrictOnDelete();
            $table->foreignUlid('assigned_by')->nullable()->constrained('users')->nullOnDelete();
            $table->timestamps();

            $table->unique(['assessment_id', 'user_id']);
        });

        Schema::create('targets', function (Blueprint $table): void {
            $table->ulid('id')->primary();
            $table->foreignUlid('workspace_id')->constrained('workspaces')->cascadeOnDelete();
            $table->foreignUlid('assessment_id')->constrained('assessments')->cascadeOnDelete();
            $table->string('name');
            $table->string('url', 2048);
            $table->string('domain');
            $table->string('authorization_reference');
            $table->string('authorization_status')->default('pending');
            $table->json('authorized_ports')->nullable();
            $table->boolean('is_primary')->default(false);
            $table->date('valid_from');
            $table->date('valid_until');
            $table->foreignUlid('created_by')->nullable()->constrained('users')->nullOnDelete();
            $table->timestamps();
            $table->softDeletes();

            $table->index('assessment_id');
            $table->index('workspace_id');
        });

        Schema::create('target_scopes', function (Blueprint $table): void {
            $table->ulid('id')->primary();
            $table->foreignUlid('target_id')->constrained('targets')->cascadeOnDelete();
            $table->string('kind');
            $table->string('value', 2048);
            $table->boolean('is_exclusion')->default(false);
            $table->string('note')->nullable();
            $table->timestamps();

            $table->index(['target_id', 'kind', 'is_exclusion']);
        });

        if (DB::getDriverName() === 'mysql') {
            DB::statement('ALTER TABLE targets ADD CONSTRAINT chk_targets_valid_window CHECK (valid_until >= valid_from)');
        }
    }

    public function down(): void
    {
        Schema::dropIfExists('target_scopes');
        Schema::dropIfExists('targets');
        Schema::dropIfExists('assessment_assignments');
        Schema::dropIfExists('assessments');
    }
};
