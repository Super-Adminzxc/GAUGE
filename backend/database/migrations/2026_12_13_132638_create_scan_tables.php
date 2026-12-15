<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('scans', function (Blueprint $table): void {
            $table->ulid('id')->primary();
            $table->foreignUlid('workspace_id')->constrained('workspaces')->cascadeOnDelete();
            $table->foreignUlid('assessment_id')->constrained('assessments')->cascadeOnDelete();
            $table->foreignUlid('target_id')->nullable()->constrained('targets')->nullOnDelete();
            $table->foreignUlid('initiated_by')->nullable()->constrained('users')->nullOnDelete();
            $table->string('tool');
            $table->string('profile')->nullable();
            $table->string('origin')->default('live');
            $table->string('status')->default('pending');
            $table->string('source_file')->nullable();
            $table->timestamp('started_at')->nullable();
            $table->timestamp('finished_at')->nullable();
            $table->unsignedInteger('duration_ms')->nullable();
            $table->unsignedInteger('alert_count')->default(0);
            $table->unsignedInteger('finding_count')->default(0);
            $table->unsignedInteger('host_count')->default(0);
            $table->unsignedInteger('open_port_count')->default(0);
            $table->text('error_message')->nullable();
            $table->json('request_payload')->nullable();
            $table->timestamp('authorization_confirmed_at')->nullable();
            $table->foreignUlid('authorization_confirmed_by')->nullable()->constrained('users')->nullOnDelete();
            $table->timestamps();
            $table->softDeletes();

            $table->index(['workspace_id', 'status', 'created_at']);
            $table->index(['assessment_id', 'created_at']);
            $table->index('target_id');
        });

        Schema::create('scan_artifacts', function (Blueprint $table): void {
            $table->ulid('id')->primary();
            $table->foreignUlid('scan_id')->constrained('scans')->cascadeOnDelete();
            $table->string('kind');
            $table->string('disk')->nullable();
            $table->string('path')->nullable();
            $table->string('mime_type')->nullable();
            $table->unsignedBigInteger('bytes')->nullable();
            $table->char('sha256', 64)->nullable();
            $table->longText('content')->nullable();
            $table->timestamp('created_at')->useCurrent();

            $table->unique(['scan_id', 'kind', 'path']);
        });

        Schema::create('recon_entries', function (Blueprint $table): void {
            $table->ulid('id')->primary();
            $table->foreignUlid('assessment_id')->constrained('assessments')->cascadeOnDelete();
            $table->foreignUlid('scan_id')->nullable()->constrained('scans')->nullOnDelete();
            $table->string('kind');
            $table->string('host')->nullable();
            $table->string('port')->nullable();
            $table->string('protocol')->nullable();
            $table->string('state')->nullable();
            $table->string('service')->nullable();
            $table->string('product')->nullable();
            $table->string('version')->nullable();
            $table->string('value', 2048);
            $table->string('source');
            $table->timestamp('collected_at')->nullable();
            $table->timestamps();

            $table->index(['assessment_id', 'kind']);
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('recon_entries');
        Schema::dropIfExists('scan_artifacts');
        Schema::dropIfExists('scans');
    }
};
