<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    /**
     * Run the migrations.
     */
    public function up(): void
    {
        Schema::table('assessments', function (Blueprint $table): void {
            $table->string('client_id')->nullable()->after('workspace_id');
            $table->string('assessor_name')->nullable()->after('lead_user_id');
            $table->string('dates_label')->nullable()->after('period_end');

            $table->unique(['workspace_id', 'client_id']);
        });

        Schema::table('targets', function (Blueprint $table): void {
            $table->string('client_id')->nullable()->after('assessment_id');

            $table->unique(['assessment_id', 'client_id']);
        });

        Schema::table('scans', function (Blueprint $table): void {
            $table->string('client_id')->nullable()->after('assessment_id');
            $table->string('target_name')->nullable()->after('target_id');

            $table->unique(['workspace_id', 'client_id']);
        });

        Schema::table('findings', function (Blueprint $table): void {
            $table->string('client_id')->nullable()->after('assessment_id');
            $table->text('ai_text')->nullable()->after('suggested_fix');

            $table->unique(['assessment_id', 'client_id']);
        });

        Schema::table('checklists', function (Blueprint $table): void {
            $table->string('client_id')->nullable()->after('assessment_id');

            $table->unique(['assessment_id', 'client_id']);
        });

        Schema::table('checklist_items', function (Blueprint $table): void {
            $table->string('client_id')->nullable()->after('checklist_id');

            $table->unique(['checklist_id', 'client_id']);
        });

        Schema::table('recon_entries', function (Blueprint $table): void {
            $table->string('client_id')->nullable()->after('assessment_id');

            $table->unique(['assessment_id', 'client_id']);
        });

        Schema::table('score_snapshots', function (Blueprint $table): void {
            $table->string('client_id')->nullable()->after('assessment_id');

            $table->unique(['assessment_id', 'client_id']);
        });

        Schema::table('targets', function (Blueprint $table): void {
            $table->date('valid_from')->nullable()->change();
            $table->date('valid_until')->nullable()->change();
        });
    }

    /**
     * Reverse the migrations.
     */
    public function down(): void
    {
        Schema::table('targets', function (Blueprint $table): void {
            $table->date('valid_from')->nullable(false)->change();
            $table->date('valid_until')->nullable(false)->change();
        });

        Schema::table('score_snapshots', function (Blueprint $table): void {
            $table->dropUnique(['assessment_id', 'client_id']);
            $table->dropColumn('client_id');
        });

        Schema::table('recon_entries', function (Blueprint $table): void {
            $table->dropUnique(['assessment_id', 'client_id']);
            $table->dropColumn('client_id');
        });

        Schema::table('checklist_items', function (Blueprint $table): void {
            $table->dropUnique(['checklist_id', 'client_id']);
            $table->dropColumn('client_id');
        });

        Schema::table('checklists', function (Blueprint $table): void {
            $table->dropUnique(['assessment_id', 'client_id']);
            $table->dropColumn('client_id');
        });

        Schema::table('findings', function (Blueprint $table): void {
            $table->dropUnique(['assessment_id', 'client_id']);
            $table->dropColumn(['client_id', 'ai_text']);
        });

        Schema::table('scans', function (Blueprint $table): void {
            $table->dropUnique(['workspace_id', 'client_id']);
            $table->dropColumn(['client_id', 'target_name']);
        });

        Schema::table('targets', function (Blueprint $table): void {
            $table->dropUnique(['assessment_id', 'client_id']);
            $table->dropColumn('client_id');
        });

        Schema::table('assessments', function (Blueprint $table): void {
            $table->dropUnique(['workspace_id', 'client_id']);
            $table->dropColumn(['client_id', 'assessor_name', 'dates_label']);
        });
    }
};
