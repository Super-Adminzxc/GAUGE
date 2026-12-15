<?php

namespace Tests\Feature;

use App\Enums\FindingSource;
use App\Enums\RemediationStatus;
use App\Enums\VerdictDecision;
use App\Models\ActivityLog;
use App\Models\AiAnalysis;
use App\Models\Assessment;
use App\Models\Checklist;
use App\Models\ChecklistItem;
use App\Models\Finding;
use App\Models\FindingVerdict;
use App\Models\Remediation;
use App\Models\Scan;
use App\Models\ScoreSnapshot;
use App\Models\Target;
use App\Models\Workspace;
use Illuminate\Database\QueryException;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Str;
use InvalidArgumentException;
use LogicException;
use Tests\TestCase;

class DatabaseSchemaTest extends TestCase
{
    use RefreshDatabase;

    public function test_domain_records_use_ulid_primary_keys(): void
    {
        $workspace = Workspace::factory()->create();
        $assessment = Assessment::factory()->for($workspace)->create();
        $target = Target::factory()->for($workspace)->for($assessment)->create();
        $scan = Scan::factory()->for($workspace)->for($assessment)->for($target)->create();
        $finding = Finding::factory()->for($workspace)->for($assessment)->create();

        foreach ([$workspace, $assessment, $target, $scan, $finding] as $model) {
            $this->assertTrue(Str::isUlid((string) $model->getKey()));
        }
    }

    public function test_assessment_reference_is_unique_per_workspace(): void
    {
        $workspace = Workspace::factory()->create();
        $otherWorkspace = Workspace::factory()->create();

        Assessment::factory()->for($workspace)->create(['reference' => 'A-001']);
        Assessment::factory()->for($otherWorkspace)->create(['reference' => 'A-001']);

        $this->assertDatabaseCount('assessments', 2);

        $this->expectException(QueryException::class);

        Assessment::factory()->for($workspace)->create(['reference' => 'A-001']);
    }

    public function test_finding_source_key_is_unique_within_an_assessment(): void
    {
        $assessment = Assessment::factory()->create();
        $attributes = [
            'workspace_id' => $assessment->workspace_id,
            'assessment_id' => $assessment->id,
            'source' => FindingSource::Zap,
            'source_key' => 'plugin-6|GET|https://example.com',
        ];

        Finding::factory()->create($attributes);

        $this->expectException(QueryException::class);

        Finding::factory()->create($attributes);
    }

    public function test_manual_findings_with_a_null_source_key_do_not_collide(): void
    {
        $assessment = Assessment::factory()->create();

        Finding::factory()->count(2)->create([
            'workspace_id' => $assessment->workspace_id,
            'assessment_id' => $assessment->id,
            'source' => FindingSource::Assessor,
            'source_key' => null,
        ]);

        $this->assertDatabaseCount('findings', 2);
    }

    public function test_rejected_verdict_requires_a_note(): void
    {
        $this->expectException(InvalidArgumentException::class);

        FindingVerdict::factory()->create([
            'decision' => VerdictDecision::Rejected,
            'note' => '   ',
        ]);
    }

    public function test_fixed_remediation_requires_a_retest_note(): void
    {
        $this->expectException(InvalidArgumentException::class);

        Remediation::factory()->create([
            'status' => RemediationStatus::Fixed,
            'retest_note' => null,
            'fixed_at' => now(),
        ]);
    }

    public function test_fixed_remediation_requires_a_fixed_at_timestamp(): void
    {
        $this->expectException(InvalidArgumentException::class);

        Remediation::factory()->create([
            'status' => RemediationStatus::Fixed,
            'retest_note' => 'Retested.',
            'fixed_at' => null,
        ]);
    }

    public function test_score_snapshot_must_be_between_zero_and_one_hundred(): void
    {
        $this->expectException(InvalidArgumentException::class);

        ScoreSnapshot::factory()->create(['score' => 101]);
    }

    public function test_target_valid_until_must_be_on_or_after_valid_from(): void
    {
        $this->expectException(InvalidArgumentException::class);

        Target::factory()->create([
            'valid_from' => '2026-02-01',
            'valid_until' => '2026-01-01',
        ]);
    }

    public function test_ai_analysis_can_never_mark_itself_verified(): void
    {
        $analysis = AiAnalysis::factory()->create(['is_verified' => true]);

        $this->assertFalse($analysis->fresh()?->is_verified);
    }

    public function test_checklist_item_positions_are_unique_per_checklist(): void
    {
        $checklist = Checklist::factory()->create();

        ChecklistItem::factory()->for($checklist)->create(['position' => 0]);

        $this->expectException(QueryException::class);

        ChecklistItem::factory()->for($checklist)->create(['position' => 0]);
    }

    public function test_deleting_an_assessment_cascades_to_findings(): void
    {
        $assessment = Assessment::factory()->create();
        $finding = Finding::factory()->create([
            'workspace_id' => $assessment->workspace_id,
            'assessment_id' => $assessment->id,
        ]);

        $assessment->forceDelete();

        $this->assertDatabaseMissing('findings', ['id' => $finding->id]);
    }

    public function test_activity_logs_are_append_only(): void
    {
        $log = ActivityLog::factory()->create();

        $this->expectException(LogicException::class);

        $log->update(['description' => 'Mutated']);
    }
}
