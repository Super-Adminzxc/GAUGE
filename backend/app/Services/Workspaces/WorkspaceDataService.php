<?php

namespace App\Services\Workspaces;

use App\Enums\AiAnalysisKind;
use App\Enums\AiAnalysisStatus;
use App\Enums\AssessmentStatus;
use App\Enums\ChecklistItemStatus;
use App\Enums\FindingSeverity;
use App\Enums\FindingSource;
use App\Enums\FindingStatus;
use App\Enums\ReconKind;
use App\Enums\RemediationStatus;
use App\Enums\ScanArtifactKind;
use App\Enums\ScanOrigin;
use App\Enums\ScanStatus;
use App\Enums\ScanTool;
use App\Enums\ScoreSnapshotReason;
use App\Enums\TargetAuthorizationStatus;
use App\Enums\TargetScopeKind;
use App\Enums\VerdictDecision;
use App\Models\ActivityLog;
use App\Models\AiAnalysis;
use App\Models\Assessment;
use App\Models\Checklist;
use App\Models\ChecklistItem;
use App\Models\Finding;
use App\Models\FindingVerdict;
use App\Models\ReconEntry;
use App\Models\Scan;
use App\Models\ScoreSnapshot;
use App\Models\Target;
use App\Models\User;
use App\Models\Workspace;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Http\Request;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use Illuminate\Validation\ValidationException;
use Throwable;

class WorkspaceDataService
{
    /**
     * Human-readable labels for activity log action keys.
     *
     * @var array<string, string>
     */
    private const ACTIVITY_LABELS = [
        'assessment.created' => 'Created assessment',
        'assessment.updated' => 'Updated assessment',
        'assessment.deleted' => 'Deleted assessment',
        'target.created' => 'Registered target',
        'target.updated' => 'Updated target',
        'target.deleted' => 'Deleted target',
        'scan.created' => 'Imported scan',
        'scan.imported' => 'Imported scan',
        'scan.updated' => 'Updated scan',
        'scan.deleted' => 'Deleted scan',
        'recon.created' => 'Imported reconnaissance',
        'recon.imported' => 'Imported reconnaissance',
        'recon.updated' => 'Updated reconnaissance',
        'recon.deleted' => 'Deleted reconnaissance',
        'finding.created' => 'Created finding',
        'finding.updated' => 'Updated finding',
        'finding.deleted' => 'Deleted finding',
        'finding.confirmed' => 'Confirmed finding',
        'finding.rejected' => 'Rejected finding',
        'finding.reset_pending' => 'Reset finding to pending',
        'remediation.updated' => 'Updated remediation',
        'remediation.fixed' => 'Marked remediation fixed',
        'ai.generated' => 'Updated AI analysis',
        'checklist.created' => 'Created checklist',
        'checklist.updated' => 'Updated checklist',
        'checklist.deleted' => 'Deleted checklist',
        'member.role_updated' => 'Updated member role',
        'member.removed' => 'Removed member',
        'member.invited' => 'Invited member',
        'member.joined' => 'Joined workspace',
        'scan.started' => 'Started scan',
    ];

    public function __construct(
        private readonly ActivityLogger $activity,
    ) {}

    /**
     * Load the normalized workspace data in the frontend document shape.
     *
     * @return array<string, mixed>
     */
    public function load(Workspace $workspace, ?User $user = null): array
    {
        return [
            ...$this->loadDomain($workspace),
            'activity' => $this->loadActivity($workspace),
            'profile' => $this->loadProfile($workspace, $user),
        ];
    }

    /**
     * Persist a complete workspace document, authorizing each changed domain.
     *
     * @param  array<string, mixed>  $payload
     * @return array<string, mixed>
     */
    public function sync(Workspace $workspace, User $user, Request $request, array $payload): array
    {
        $current = $this->loadDomain($workspace);
        $incoming = $this->normalizeDocument($payload);
        $diffs = $this->diffDocument($current, $incoming);

        if (! $this->hasChanges($diffs)) {
            return $this->load($workspace, $user);
        }

        $this->authorizeChanges($workspace, $user, $current, $incoming, $diffs);
        $this->validateBusinessRules($incoming);

        DB::transaction(function () use ($workspace, $user, $request, $current, $incoming, $diffs): void {
            $this->saveAssessments($workspace, $user, $incoming);
            $this->saveTargets($workspace, $user, $incoming);
            $this->saveScans($workspace, $user, $incoming);
            $this->saveFindings($workspace, $user, $incoming);
            $this->saveChecklists($workspace, $user, $incoming);
            $this->saveRecon($workspace, $incoming);
            $this->saveSnapshots($workspace, $user, $incoming);

            $this->deleteRemoved($workspace, $current, $incoming);
            $this->logChanges($request, $workspace, $current, $incoming, $diffs);
        });

        return $this->load($workspace, $user);
    }

    /**
     * @return array<string, list<array<string, mixed>>>
     */
    private function loadDomain(Workspace $workspace): array
    {
        $assessments = Assessment::query()
            ->where('workspace_id', $workspace->id)
            ->orderBy('created_at')
            ->orderBy('id')
            ->get();

        $assessmentIds = $assessments->pluck('id')->all();
        $assessmentClientIds = $assessments
            ->mapWithKeys(fn (Assessment $assessment): array => [$assessment->id => $this->clientId($assessment)])
            ->all();

        $targets = Target::query()
            ->where('workspace_id', $workspace->id)
            ->with('scopes')
            ->orderBy('created_at')
            ->orderBy('id')
            ->get();
        $targetClientIds = $targets
            ->mapWithKeys(fn (Target $target): array => [$target->id => $this->clientId($target)])
            ->all();
        $primaryTargets = $targets->where('is_primary', true)->keyBy('assessment_id');

        $scans = Scan::query()
            ->where('workspace_id', $workspace->id)
            ->where('origin', ScanOrigin::Import)
            ->with(['target', 'artifacts'])
            ->orderBy('created_at')
            ->orderBy('id')
            ->get();

        $recon = ReconEntry::query()
            ->whereIn('assessment_id', $assessmentIds)
            ->orderBy('collected_at')
            ->orderBy('id')
            ->get();

        $findings = Finding::query()
            ->where('workspace_id', $workspace->id)
            ->with(['remediation', 'aiAnalyses', 'verdicts'])
            ->orderBy('created_at')
            ->orderBy('id')
            ->get();

        $checklists = Checklist::query()
            ->whereIn('assessment_id', $assessmentIds)
            ->with('items')
            ->orderBy('created_at')
            ->orderBy('id')
            ->get();

        $snapshots = ScoreSnapshot::query()
            ->whereIn('assessment_id', $assessmentIds)
            ->orderBy('recorded_at')
            ->orderBy('id')
            ->get();

        return [
            'assessments' => $assessments
                ->map(fn (Assessment $assessment): array => $this->assessmentData(
                    $assessment,
                    $primaryTargets->get($assessment->id),
                    $targetClientIds,
                ))
                ->values()
                ->all(),
            'targets' => $targets
                ->map(fn (Target $target): array => $this->targetData($target, $assessmentClientIds))
                ->values()
                ->all(),
            'scans' => $scans
                ->map(fn (Scan $scan): array => $this->scanData($scan, $assessmentClientIds))
                ->values()
                ->all(),
            'recon' => $recon
                ->map(fn (ReconEntry $entry): array => $this->reconData($entry, $assessmentClientIds))
                ->values()
                ->all(),
            'findings' => $findings
                ->map(fn (Finding $finding): array => $this->findingData($finding, $assessmentClientIds))
                ->values()
                ->all(),
            'checklists' => $checklists
                ->map(fn (Checklist $checklist): array => $this->checklistData($checklist, $assessmentClientIds))
                ->values()
                ->all(),
            'snapshots' => $snapshots
                ->map(fn (ScoreSnapshot $snapshot): array => $this->snapshotData($snapshot, $assessmentClientIds))
                ->values()
                ->all(),
        ];
    }

    /**
     * @param  array<string, string>  $targetClientIds
     * @return array<string, mixed>
     */
    private function assessmentData(Assessment $assessment, ?Target $primaryTarget, array $targetClientIds): array
    {
        return [
            'id' => $this->clientId($assessment),
            'name' => $assessment->name,
            'targetId' => $primaryTarget !== null ? ($targetClientIds[$primaryTarget->id] ?? null) : null,
            'status' => ucfirst($assessment->status->value),
            'created' => $assessment->created_at?->toDateString() ?? now()->toDateString(),
            'updated' => $assessment->updated_at?->toDateString() ?? now()->toDateString(),
            'assessor' => $assessment->assessor_name ?? '',
            'dates' => $assessment->dates_label,
        ];
    }

    /**
     * @param  array<string, string>  $assessmentClientIds
     * @return array<string, mixed>
     */
    private function targetData(Target $target, array $assessmentClientIds): array
    {
        $scopes = $target->scopes;
        $ports = $target->authorized_ports;
        $ports = is_array($ports) ? array_map(static fn (mixed $port): string => (string) $port, $ports) : [];

        return [
            'id' => $this->clientId($target),
            'assessmentId' => $assessmentClientIds[$target->assessment_id] ?? $target->assessment_id,
            'name' => $target->name,
            'url' => $target->url,
            'domain' => $target->domain,
            'authorizedIps' => $scopes
                ->filter(fn ($scope): bool => ! $scope->is_exclusion && in_array($scope->kind, [TargetScopeKind::Ip, TargetScopeKind::Cidr], true))
                ->pluck('value')
                ->sort()
                ->values()
                ->all(),
            'ports' => implode(', ', $ports),
            'includedEndpoints' => $scopes
                ->filter(fn ($scope): bool => ! $scope->is_exclusion && $scope->kind === TargetScopeKind::Endpoint)
                ->pluck('value')
                ->sort()
                ->values()
                ->all(),
            'exclusions' => $scopes
                ->filter(fn ($scope): bool => $scope->is_exclusion)
                ->pluck('value')
                ->sort()
                ->values()
                ->all(),
            'authorizationReference' => $target->authorization_reference ?? '',
            'validFrom' => $target->valid_from?->toDateString() ?? '',
            'validUntil' => $target->valid_until?->toDateString() ?? '',
        ];
    }

    /**
     * @param  array<string, string>  $assessmentClientIds
     * @return array<string, mixed>
     */
    private function scanData(Scan $scan, array $assessmentClientIds): array
    {
        $artifact = $scan->artifacts->first(
            fn ($artifact): bool => $artifact->kind === ScanArtifactKind::Raw && $artifact->path === 'raw-output',
        ) ?? $scan->artifacts->firstWhere('kind', ScanArtifactKind::Raw);

        $payload = [
            'id' => $this->clientId($scan),
            'assessmentId' => $assessmentClientIds[$scan->assessment_id] ?? $scan->assessment_id,
            'targetName' => $scan->target_name ?? $scan->target?->name ?? '',
            'tool' => $this->scanToolLabel($scan->tool),
            'status' => $scan->status->value,
            'sourceFile' => $scan->source_file ?? '',
            'importedAt' => ($scan->created_at ?? $scan->finished_at ?? now())->format('Y-m-d H:i'),
            'alertCount' => (int) $scan->alert_count,
            'findingCount' => (int) $scan->finding_count,
            'hostCount' => (int) $scan->host_count,
            'openPortCount' => (int) $scan->open_port_count,
            'rawOutput' => $artifact?->content ?? '',
        ];

        if ($scan->tool === ScanTool::Nuclei || $scan->tool === ScanTool::Sslyze) {
            $issueCount = is_array($scan->request_payload) && isset($scan->request_payload['issue_count'])
                ? (int) $scan->request_payload['issue_count']
                : (int) $scan->finding_count;
            $payload['issueCount'] = $issueCount;
        }

        return $payload;
    }

    /**
     * @param  array<string, string>  $assessmentClientIds
     * @return array<string, mixed>
     */
    private function reconData(ReconEntry $entry, array $assessmentClientIds): array
    {
        return [
            'id' => $this->clientId($entry),
            'assessmentId' => $assessmentClientIds[$entry->assessment_id] ?? $entry->assessment_id,
            'kind' => $entry->kind->value,
            'host' => $entry->host,
            'port' => $entry->port,
            'protocol' => $entry->protocol,
            'state' => $entry->state,
            'service' => $entry->service,
            'product' => $entry->product,
            'version' => $entry->version,
            'value' => $entry->value,
            'source' => $entry->source,
            'collectedAt' => $entry->collected_at?->toDateString() ?? now()->toDateString(),
        ];
    }

    /**
     * @param  array<string, string>  $assessmentClientIds
     * @return array<string, mixed>
     */
    private function findingData(Finding $finding, array $assessmentClientIds): array
    {
        $analyses = $finding->aiAnalyses
            ->sortByDesc(fn (AiAnalysis $analysis): string => sprintf(
                '%020d-%020d',
                $analysis->generated_at?->getTimestamp() ?? 0,
                $analysis->created_at?->getTimestamp() ?? 0,
            ))
            ->values();
        $interpretation = $analyses->first(fn (AiAnalysis $analysis): bool => $analysis->kind === AiAnalysisKind::Interpretation);
        $remediationAnalysis = $analyses->first(fn (AiAnalysis $analysis): bool => $analysis->kind === AiAnalysisKind::Remediation);
        $latestAnalysis = $analyses->first();

        $data = [
            'id' => $this->clientId($finding),
            'assessmentId' => $assessmentClientIds[$finding->assessment_id] ?? $finding->assessment_id,
            'severity' => ucfirst($finding->severity->value),
            'status' => ucfirst($finding->status->value),
            'title' => $finding->title,
            'endpoint' => $finding->endpoint,
            'source' => $this->findingSourceLabel($finding->source),
            'date' => $finding->found_at?->toDateString() ?? now()->toDateString(),
            'evidence' => $finding->evidence ?? '',
            'ai' => $finding->ai_text ?? '',
            'fix' => $finding->suggested_fix ?? '',
        ];

        foreach ([
            'description' => $finding->description,
            'confidence' => $finding->confidence,
            'reference' => $finding->reference_text,
            'impact' => $finding->impact,
            'verdictNote' => $finding->verdict_note,
            'pluginId' => $finding->plugin_id,
            'cweid' => $finding->cwe_id,
            'method' => $finding->method,
            'url' => $finding->url,
            'param' => $finding->param,
        ] as $key => $value) {
            if ($value !== null) {
                $data[$key] = $value;
            }
        }

        if ($interpretation !== null) {
            $data['aiAnalysis'] = $interpretation->payload;
        }

        if ($remediationAnalysis !== null) {
            $data['aiRemediation'] = $remediationAnalysis->payload;
        }

        if ($latestAnalysis?->model !== null) {
            $data['aiModel'] = $latestAnalysis->model;
        }

        if ($latestAnalysis?->generated_at !== null) {
            $data['aiGeneratedAt'] = $latestAnalysis->generated_at->format('Y-m-d H:i');
        }

        if ($finding->remediation !== null) {
            $data['remediation'] = [
                'owner' => $finding->remediation->owner_name ?? '',
                'dueDate' => $finding->remediation->due_date?->toDateString() ?? '',
                'status' => $this->remediationStatusLabel($finding->remediation->status),
                'retestNote' => $finding->remediation->retest_note ?? '',
            ];
        }

        return $data;
    }

    /**
     * @param  array<string, string>  $assessmentClientIds
     * @return array<string, mixed>
     */
    private function checklistData(Checklist $checklist, array $assessmentClientIds): array
    {
        return [
            'id' => $this->clientId($checklist),
            'assessmentId' => $assessmentClientIds[$checklist->assessment_id] ?? $checklist->assessment_id,
            'name' => $checklist->name,
            'items' => $checklist->items
                ->map(fn (ChecklistItem $item): array => [
                    'id' => $this->clientId($item),
                    'label' => $item->label,
                    'status' => $this->checklistStatusLabel($item->status),
                    'note' => $item->note ?? '',
                ])
                ->values()
                ->all(),
        ];
    }

    /**
     * @param  array<string, string>  $assessmentClientIds
     * @return array<string, mixed>
     */
    private function snapshotData(ScoreSnapshot $snapshot, array $assessmentClientIds): array
    {
        $recordedAt = $snapshot->recorded_at ?? $snapshot->created_at ?? now();

        return [
            'id' => $this->clientId($snapshot),
            'assessmentId' => $assessmentClientIds[$snapshot->assessment_id] ?? $snapshot->assessment_id,
            'date' => $recordedAt->toDateString(),
            'time' => $recordedAt->format('Y-m-d H:i'),
            'score' => (int) $snapshot->score,
        ];
    }

    /**
     * @return list<array<string, mixed>>
     */
    private function loadActivity(Workspace $workspace): array
    {
        return ActivityLog::query()
            ->where('workspace_id', $workspace->id)
            ->with('actor')
            ->orderByDesc('created_at')
            ->orderByDesc('id')
            ->limit(250)
            ->get()
            ->map(function (ActivityLog $log): array {
                $properties = $log->properties ?? [];
                $object = $properties['object'] ?? $log->subject_id ?? $log->description;

                return [
                    'id' => $log->id,
                    'time' => $log->created_at?->format('Y-m-d H:i') ?? '',
                    'user' => $log->actor?->name ?? 'System',
                    'action' => self::ACTIVITY_LABELS[$log->action] ?? Str::headline(str_replace('.', ' ', $log->action)),
                    'object' => is_scalar($object) ? (string) $object : '',
                ];
            })
            ->values()
            ->all();
    }

    /**
     * @return array{userName: string, role: string}
     */
    private function loadProfile(Workspace $workspace, ?User $user): array
    {
        $membership = $user?->membershipFor($workspace);
        $roleKey = $membership?->role?->key;

        return [
            'userName' => $user?->name ?? 'Assessor',
            'role' => match ($roleKey) {
                'admin' => 'Admin',
                'assessor' => 'Assessor',
                default => 'Viewer',
            },
        ];
    }

    private function clientId(Model $model): string
    {
        $clientId = $model->getAttribute('client_id');
        $reference = $model->getAttribute('reference');

        return (string) ($clientId ?: $reference ?: $model->getKey());
    }

    private function scanToolLabel(ScanTool $tool): string
    {
        return match ($tool) {
            ScanTool::Zap => 'OWASP ZAP',
            ScanTool::Nmap => 'Nmap',
            ScanTool::Burp => 'Burp',
            ScanTool::Nuclei => 'Nuclei',
            ScanTool::Sslyze => 'SSLyze',
        };
    }

    private function findingSourceLabel(FindingSource $source): string
    {
        return match ($source) {
            FindingSource::Zap => 'OWASP ZAP',
            FindingSource::Nmap => 'Nmap',
            FindingSource::Burp => 'Burp',
            FindingSource::Nuclei => 'Nuclei',
            FindingSource::Sslyze => 'SSLyze',
            FindingSource::Assessor => 'Assessor test',
        };
    }

    private function remediationStatusLabel(RemediationStatus $status): string
    {
        return match ($status) {
            RemediationStatus::Open => 'Open',
            RemediationStatus::InProgress => 'In progress',
            RemediationStatus::ReadyForRetest => 'Ready for retest',
            RemediationStatus::Fixed => 'Fixed',
        };
    }

    private function checklistStatusLabel(ChecklistItemStatus $status): string
    {
        return match ($status) {
            ChecklistItemStatus::NotTested => 'Not tested',
            ChecklistItemStatus::Passed => 'Passed',
            ChecklistItemStatus::Failed => 'Failed',
            ChecklistItemStatus::NotApplicable => 'Not applicable',
        };
    }

    /**
     * @param  array<string, mixed>  $payload
     * @return array<string, list<array<string, mixed>>>
     */
    private function normalizeDocument(array $payload): array
    {
        $document = [];

        foreach (['assessments', 'targets', 'scans', 'recon', 'findings', 'checklists', 'snapshots'] as $key) {
            $document[$key] = array_values(is_array($payload[$key] ?? null) ? $payload[$key] : []);
        }

        return $document;
    }

    /**
     * @param  array<string, list<array<string, mixed>>>  $current
     * @param  array<string, list<array<string, mixed>>>  $incoming
     * @return array<string, array{added: list<string>, updated: list<string>, removed: list<string>}>
     */
    private function diffDocument(array $current, array $incoming): array
    {
        return [
            'assessments' => $this->diff($current['assessments'], $incoming['assessments'], fn (array $assessment): string => $this->assessmentFingerprint($assessment)),
            'targets' => $this->diff($current['targets'], $incoming['targets'], fn (array $target): string => $this->targetFingerprint($target)),
            'scans' => $this->diff($current['scans'], $incoming['scans'], fn (array $scan): string => $this->scanFingerprint($scan)),
            'recon' => $this->diff($current['recon'], $incoming['recon'], fn (array $entry): string => $this->reconFingerprint($entry)),
            'findings' => $this->diff($current['findings'], $incoming['findings'], fn (array $finding): string => $this->findingFingerprint($finding)),
            'checklists' => $this->diff($current['checklists'], $incoming['checklists'], fn (array $checklist): string => $this->checklistFingerprint($checklist)),
            'snapshots' => $this->diff($current['snapshots'], $incoming['snapshots'], fn (array $snapshot): string => $this->snapshotFingerprint($snapshot)),
        ];
    }

    /**
     * @param  list<array<string, mixed>>  $current
     * @param  list<array<string, mixed>>  $incoming
     * @return array{added: list<string>, updated: list<string>, removed: list<string>}
     */
    private function diff(array $current, array $incoming, callable $fingerprint): array
    {
        $currentById = $this->keyById($current);
        $incomingById = $this->keyById($incoming);
        $added = [];
        $updated = [];

        foreach ($incomingById as $id => $item) {
            if (! array_key_exists($id, $currentById)) {
                $added[] = $id;
            } elseif ($fingerprint($item) !== $fingerprint($currentById[$id])) {
                $updated[] = $id;
            }
        }

        return [
            'added' => $added,
            'updated' => $updated,
            'removed' => array_values(array_diff(array_keys($currentById), array_keys($incomingById))),
        ];
    }

    /**
     * @param  list<array<string, mixed>>  $items
     * @return array<string, array<string, mixed>>
     */
    private function keyById(array $items): array
    {
        $keyed = [];

        foreach ($items as $item) {
            $keyed[(string) $item['id']] = $item;
        }

        return $keyed;
    }

    /**
     * @param  array<string, array{added: list<string>, updated: list<string>, removed: list<string>}>  $diffs
     */
    private function hasChanges(array $diffs): bool
    {
        foreach ($diffs as $diff) {
            if ($diff['added'] !== [] || $diff['updated'] !== [] || $diff['removed'] !== []) {
                return true;
            }
        }

        return false;
    }

    /**
     * @param  array<string, list<array<string, mixed>>>  $current
     * @param  array<string, list<array<string, mixed>>>  $incoming
     * @param  array<string, array{added: list<string>, updated: list<string>, removed: list<string>}>  $diffs
     */
    private function authorizeChanges(Workspace $workspace, User $user, array $current, array $incoming, array $diffs): void
    {
        if ($incoming['assessments'] === [] && count($current['assessments']) > 1) {
            $this->assertPermission($user, $workspace, 'data.purge');
        }

        if ($diffs['assessments']['added'] !== []) {
            $this->assertPermission($user, $workspace, 'assessments.create');
        }

        if ($diffs['assessments']['updated'] !== []) {
            $this->assertPermission($user, $workspace, 'assessments.update');
        }

        if ($diffs['assessments']['removed'] !== []) {
            $this->assertPermission($user, $workspace, 'assessments.delete');
        }

        $deletedAssessments = array_flip($diffs['assessments']['removed']);
        $currentTargets = $this->keyById($current['targets']);
        $currentScans = $this->keyById($current['scans']);
        $currentRecon = $this->keyById($current['recon']);
        $currentFindings = $this->keyById($current['findings']);
        $currentChecklists = $this->keyById($current['checklists']);

        if ($diffs['targets']['added'] !== []) {
            $this->assertPermission($user, $workspace, 'targets.create');
        }

        if ($diffs['targets']['updated'] !== []) {
            $this->assertPermission($user, $workspace, 'targets.update');
        }

        foreach ($diffs['targets']['removed'] as $id) {
            if (! isset($deletedAssessments[$currentTargets[$id]['assessmentId']])) {
                $this->assertPermission($user, $workspace, 'targets.delete');
            }
        }

        if ($diffs['scans']['added'] !== [] || $diffs['scans']['updated'] !== []) {
            $this->assertPermission($user, $workspace, 'scans.run');
        }

        foreach ($diffs['scans']['removed'] as $id) {
            if (! isset($deletedAssessments[$currentScans[$id]['assessmentId']])) {
                $this->assertPermission($user, $workspace, 'scans.delete');
            }
        }

        if ($diffs['recon']['added'] !== [] || $diffs['recon']['updated'] !== []) {
            $this->assertPermission($user, $workspace, 'recon.import');
        }

        foreach ($diffs['recon']['removed'] as $id) {
            if (! isset($deletedAssessments[$currentRecon[$id]['assessmentId']])) {
                $this->assertPermission($user, $workspace, 'recon.delete');
            }
        }

        if ($diffs['findings']['added'] !== []) {
            $this->assertPermission($user, $workspace, 'findings.create');
        }

        if ($diffs['findings']['updated'] !== []) {
            $this->assertPermission($user, $workspace, 'findings.update');
        }

        foreach ($diffs['findings']['removed'] as $id) {
            if (! isset($deletedAssessments[$currentFindings[$id]['assessmentId']])) {
                $this->assertPermission($user, $workspace, 'findings.delete');
            }
        }

        $incomingFindings = $this->keyById($incoming['findings']);

        foreach ([...$diffs['findings']['added'], ...$diffs['findings']['updated']] as $id) {
            $before = $currentFindings[$id] ?? null;
            $after = $incomingFindings[$id];

            if ($before === null || $before['status'] !== $after['status'] || ($before['verdictNote'] ?? null) !== ($after['verdictNote'] ?? null)) {
                $this->assertPermission($user, $workspace, 'findings.verify');
            }

            $remediationChanged = $before === null
                ? ($after['remediation'] ?? null) !== null
                : $this->remediationFingerprint($before) !== $this->remediationFingerprint($after);

            if ($remediationChanged) {
                $this->assertPermission($user, $workspace, 'findings.remediate');

                if (($after['remediation']['status'] ?? null) === 'Fixed' && ($before['remediation']['status'] ?? null) !== 'Fixed') {
                    $this->assertPermission($user, $workspace, 'findings.mark_fixed');
                }
            }

            $aiChanged = $before === null
                ? $this->aiFingerprint($after) !== $this->aiFingerprint([])
                : $this->aiFingerprint($before) !== $this->aiFingerprint($after);

            if ($aiChanged) {
                $this->assertPermission($user, $workspace, 'ai.run');
            }
        }

        if ($diffs['checklists']['added'] !== [] || $diffs['checklists']['updated'] !== []) {
            $this->assertPermission($user, $workspace, 'checklists.manage');
        }

        foreach ($diffs['checklists']['removed'] as $id) {
            if (! isset($deletedAssessments[$currentChecklists[$id]['assessmentId']])) {
                $this->assertPermission($user, $workspace, 'checklists.manage');
            }
        }
    }

    private function assertPermission(User $user, Workspace $workspace, string $permission): void
    {
        if (! $user->hasPermission($permission, $workspace)) {
            abort(403, "You do not have permission to perform this action. Missing permission: {$permission}");
        }
    }

    /**
     * @param  array<string, list<array<string, mixed>>>  $incoming
     */
    private function validateBusinessRules(array $incoming): void
    {
        foreach ($incoming['findings'] as $finding) {
            if (($finding['status'] ?? null) === 'Rejected' && $this->nullableString($finding['verdictNote'] ?? null) === null) {
                throw ValidationException::withMessages([
                    'findings' => ['A rejection note is required when rejecting a finding.'],
                ]);
            }

            $remediation = $finding['remediation'] ?? null;

            if (is_array($remediation) && ($remediation['status'] ?? null) === 'Fixed' && $this->nullableString($remediation['retestNote'] ?? null) === null) {
                throw ValidationException::withMessages([
                    'findings' => ['A retest note is required when marking a remediation fixed.'],
                ]);
            }
        }
    }

    /**
     * @param  array<string, list<array<string, mixed>>>  $incoming
     */
    private function saveAssessments(Workspace $workspace, User $user, array $incoming): void
    {
        foreach ($incoming['assessments'] as $data) {
            $assessment = $this->findAssessment($workspace, $data['id']);

            if ($assessment === null) {
                $assessment = new Assessment([
                    'workspace_id' => $workspace->id,
                    'client_id' => $data['id'],
                    'reference' => $data['id'],
                    'created_by' => $user->id,
                ]);
            }

            if ($assessment->trashed()) {
                $assessment->restore();
            }

            [$periodStart, $periodEnd] = $this->periodBounds($data['dates'] ?? null);

            $assessment->fill([
                'client_id' => $data['id'],
                'name' => $data['name'],
                'status' => $this->assessmentStatus($data['status']),
                'assessor_name' => $this->nullableString($data['assessor']),
                'dates_label' => $this->nullableString($data['dates'] ?? null),
                'period_start' => $periodStart,
                'period_end' => $periodEnd,
                'created_at' => $this->parseDate($data['created'] ?? null) ?? now(),
                'updated_at' => $this->parseDate($data['updated'] ?? null) ?? now(),
            ]);
            $assessment->save();
        }
    }

    /**
     * @param  array<string, list<array<string, mixed>>>  $incoming
     */
    private function saveTargets(Workspace $workspace, User $user, array $incoming): void
    {
        $assessments = $this->assessmentsByClientId($workspace);
        $primaryTargets = [];

        foreach ($incoming['assessments'] as $assessment) {
            $primaryTargets[$assessment['id']] = $assessment['targetId'] ?? null;
        }

        foreach ($incoming['targets'] as $data) {
            $assessment = $assessments[$data['assessmentId']] ?? null;

            if ($assessment === null) {
                continue;
            }

            $target = $this->findTarget($workspace, $assessment, $data['id']);

            if ($target === null) {
                $target = new Target([
                    'workspace_id' => $workspace->id,
                    'assessment_id' => $assessment->id,
                    'client_id' => $data['id'],
                    'created_by' => $user->id,
                ]);
            }

            if ($target->trashed()) {
                $target->restore();
            }

            $ports = $this->nullableString($data['ports'] ?? null);

            $target->fill([
                'client_id' => $data['id'],
                'name' => $data['name'],
                'url' => $data['url'],
                'domain' => $data['domain'],
                'authorization_reference' => $data['authorizationReference'] ?? '',
                'authorization_status' => $this->nullableString($data['authorizationReference'] ?? null) !== null
                    ? TargetAuthorizationStatus::Authorized
                    : TargetAuthorizationStatus::Pending,
                'authorized_ports' => $ports !== null ? [$ports] : null,
                'is_primary' => ($primaryTargets[$data['assessmentId']] ?? null) === $data['id'],
                'valid_from' => $this->parseDate($data['validFrom'] ?? null),
                'valid_until' => $this->parseDate($data['validUntil'] ?? null),
            ]);
            $target->save();

            $this->syncTargetScopes($target, $data);
        }
    }

    /**
     * @param  array<string, mixed>  $data
     */
    private function syncTargetScopes(Target $target, array $data): void
    {
        $desired = [];

        foreach ($this->stringList($data['authorizedIps'] ?? []) as $ip) {
            $desired[] = [
                'kind' => str_contains($ip, '/') ? TargetScopeKind::Cidr : TargetScopeKind::Ip,
                'value' => $ip,
                'is_exclusion' => false,
            ];
        }

        foreach ($this->stringList($data['includedEndpoints'] ?? []) as $endpoint) {
            $desired[] = [
                'kind' => TargetScopeKind::Endpoint,
                'value' => $endpoint,
                'is_exclusion' => false,
            ];
        }

        foreach ($this->stringList($data['exclusions'] ?? []) as $exclusion) {
            $desired[] = [
                'kind' => TargetScopeKind::Endpoint,
                'value' => $exclusion,
                'is_exclusion' => true,
            ];
        }

        $current = $target->scopes()
            ->get()
            ->map(fn ($scope): array => [
                'kind' => $scope->kind->value,
                'value' => $scope->value,
                'is_exclusion' => (bool) $scope->is_exclusion,
            ])
            ->all();

        $desiredFingerprint = $this->fingerprint(array_map(fn (array $scope): array => [
            'kind' => $scope['kind']->value,
            'value' => $scope['value'],
            'is_exclusion' => $scope['is_exclusion'],
        ], $desired));

        if ($desiredFingerprint === $this->fingerprint($current)) {
            return;
        }

        $target->scopes()->delete();

        foreach ($desired as $scope) {
            $target->scopes()->create([
                'kind' => $scope['kind'],
                'value' => $scope['value'],
                'is_exclusion' => $scope['is_exclusion'],
            ]);
        }
    }

    /**
     * @param  array<string, list<array<string, mixed>>>  $incoming
     */
    private function saveScans(Workspace $workspace, User $user, array $incoming): void
    {
        $assessments = $this->assessmentsByClientId($workspace);

        foreach ($incoming['scans'] as $data) {
            $assessment = $assessments[$data['assessmentId']] ?? null;

            if ($assessment === null) {
                continue;
            }

            $scan = $this->findScan($workspace, $data['id']);

            if ($scan === null) {
                $scan = new Scan([
                    'workspace_id' => $workspace->id,
                    'assessment_id' => $assessment->id,
                    'client_id' => $data['id'],
                    'initiated_by' => $user->id,
                    'origin' => ScanOrigin::Import,
                ]);
            }

            if ($scan->trashed()) {
                $scan->restore();
            }

            $importedAt = $this->parseDateTime($data['importedAt'] ?? null) ?? now();

            $tool = $this->scanTool($data['tool']);
            $requestPayload = is_array($scan->request_payload) ? $scan->request_payload : [];

            if ($tool === ScanTool::Nuclei || $tool === ScanTool::Sslyze || array_key_exists('issueCount', $data)) {
                $requestPayload['issue_count'] = (int) ($data['issueCount'] ?? $data['findingCount'] ?? 0);
            }

            $scan->fill([
                'assessment_id' => $assessment->id,
                'client_id' => $data['id'],
                'origin' => ScanOrigin::Import,
                'target_name' => $this->nullableString($data['targetName'] ?? null),
                'tool' => $tool,
                'status' => $this->scanStatus($data['status']),
                'source_file' => $this->nullableString($data['sourceFile'] ?? null),
                'started_at' => $importedAt,
                'finished_at' => $importedAt,
                'alert_count' => (int) $data['alertCount'],
                'finding_count' => (int) $data['findingCount'],
                'host_count' => (int) $data['hostCount'],
                'open_port_count' => (int) $data['openPortCount'],
                'request_payload' => $requestPayload !== [] ? $requestPayload : null,
                'created_at' => $importedAt,
            ]);
            $scan->save();

            $this->syncScanArtifact($scan, (string) ($data['rawOutput'] ?? ''));
        }
    }

    private function syncScanArtifact(Scan $scan, string $rawOutput): void
    {
        $artifact = $scan->artifacts()
            ->where('kind', ScanArtifactKind::Raw)
            ->where('path', 'raw-output')
            ->first();

        if ($rawOutput === '') {
            $artifact?->delete();

            return;
        }

        if ($artifact !== null && $artifact->content === $rawOutput) {
            return;
        }

        $scan->artifacts()->updateOrCreate(
            ['kind' => ScanArtifactKind::Raw, 'path' => 'raw-output'],
            [
                'disk' => null,
                'mime_type' => 'text/plain',
                'bytes' => strlen($rawOutput),
                'sha256' => hash('sha256', $rawOutput),
                'content' => $rawOutput,
            ],
        );
    }

    /**
     * @param  array<string, list<array<string, mixed>>>  $incoming
     */
    private function saveFindings(Workspace $workspace, User $user, array $incoming): void
    {
        $assessments = $this->assessmentsByClientId($workspace);

        foreach ($incoming['findings'] as $data) {
            $assessment = $assessments[$data['assessmentId']] ?? null;

            if ($assessment === null) {
                continue;
            }

            $finding = $this->findFinding($workspace, $assessment, $data['id']);
            $previousStatus = $finding?->status;

            if ($finding === null) {
                $finding = new Finding([
                    'workspace_id' => $workspace->id,
                    'assessment_id' => $assessment->id,
                    'client_id' => $data['id'],
                    'reference' => $data['id'],
                    'created_by' => $user->id,
                ]);
            }

            if ($finding->trashed()) {
                $finding->restore();
            }

            $status = $this->findingStatus($data['status']);

            $finding->fill([
                'client_id' => $data['id'],
                'reference' => $data['id'],
                'title' => $data['title'],
                'severity' => $this->findingSeverity($data['severity']),
                'status' => $status,
                'source' => $this->findingSource($data['source']),
                'source_key' => $this->findingSourceKey($data),
                'endpoint' => $data['endpoint'],
                'method' => $this->nullableString($data['method'] ?? null),
                'url' => $this->nullableString($data['url'] ?? null),
                'param' => $this->nullableString($data['param'] ?? null),
                'description' => $this->nullableString($data['description'] ?? null),
                'confidence' => $this->nullableString($data['confidence'] ?? null),
                'evidence' => $data['evidence'] ?? '',
                'reference_text' => $this->nullableString($data['reference'] ?? null),
                'impact' => $this->nullableString($data['impact'] ?? null),
                'suggested_fix' => $this->nullableString($data['fix'] ?? null),
                'ai_text' => $this->nullableString($data['ai'] ?? null),
                'plugin_id' => $this->nullableString($data['pluginId'] ?? null),
                'cwe_id' => $this->nullableString($data['cweid'] ?? null),
                'found_at' => $this->parseDate($data['date'] ?? null) ?? now(),
                'verdict_note' => $this->nullableString($data['verdictNote'] ?? null),
                'verified_by' => $status === FindingStatus::Pending ? null : ($finding->verified_by ?? $user->id),
                'verified_at' => $status === FindingStatus::Pending ? null : ($finding->verified_at ?? now()),
            ]);
            $finding->save();

            if ($previousStatus !== $status) {
                FindingVerdict::query()->create([
                    'finding_id' => $finding->id,
                    'user_id' => $user->id,
                    'decision' => match ($status) {
                        FindingStatus::Confirmed => VerdictDecision::Confirmed,
                        FindingStatus::Rejected => VerdictDecision::Rejected,
                        FindingStatus::Pending => VerdictDecision::ResetPending,
                    },
                    'note' => $this->nullableString($data['verdictNote'] ?? null),
                    'decided_at' => now(),
                ]);
            }

            $this->syncRemediation($finding, $user, $data['remediation'] ?? null);
            $this->syncAiAnalyses($finding, $user, $data);
        }
    }

    private function syncRemediation(Finding $finding, User $user, mixed $remediation): void
    {
        if (! is_array($remediation)) {
            $finding->remediation()->delete();

            return;
        }

        $status = $this->remediationStatus($remediation['status'] ?? 'Open');
        $existing = $finding->remediation;
        $fixedAt = $status === RemediationStatus::Fixed
            ? ($existing?->fixed_at ?? now())
            : null;

        $finding->remediation()->updateOrCreate(
            ['finding_id' => $finding->id],
            [
                'owner_name' => $this->nullableString($remediation['owner'] ?? null),
                'due_date' => $this->parseDate($remediation['dueDate'] ?? null),
                'status' => $status,
                'retest_note' => $this->nullableString($remediation['retestNote'] ?? null),
                'fixed_by' => $status === RemediationStatus::Fixed ? $user->id : null,
                'fixed_at' => $fixedAt,
            ],
        );
    }

    /**
     * @param  array<string, mixed>  $data
     */
    private function syncAiAnalyses(Finding $finding, User $user, array $data): void
    {
        $this->syncAiAnalysisKind($finding, $user, AiAnalysisKind::Interpretation, $data['aiAnalysis'] ?? null, $data);
        $this->syncAiAnalysisKind($finding, $user, AiAnalysisKind::Remediation, $data['aiRemediation'] ?? null, $data);
    }

    /**
     * @param  array<string, mixed>  $data
     */
    private function syncAiAnalysisKind(Finding $finding, User $user, AiAnalysisKind $kind, mixed $payload, array $data): void
    {
        $latest = $finding->aiAnalyses()
            ->where('kind', $kind)
            ->orderByDesc('generated_at')
            ->orderByDesc('created_at')
            ->first();

        if (! is_array($payload)) {
            $finding->aiAnalyses()->where('kind', $kind)->delete();

            return;
        }

        $model = $this->nullableString($data['aiModel'] ?? null) ?? $latest?->model ?? 'unknown';
        $requestedGeneratedAt = $this->parseDateTime($data['aiGeneratedAt'] ?? null);
        $generatedAt = $requestedGeneratedAt ?? now();

        if ($latest !== null
            && $this->fingerprint($latest->payload) === $this->fingerprint($payload)
            && $latest->model === $model
            && ($requestedGeneratedAt === null || $latest->generated_at?->equalTo($requestedGeneratedAt))) {
            return;
        }

        $finding->aiAnalyses()->create([
            'kind' => $kind,
            'provider' => 'client',
            'model' => $model,
            'input_hash' => hash('sha256', $this->fingerprint($payload)),
            'payload' => $payload,
            'limitations' => $kind === AiAnalysisKind::Interpretation
                ? $this->nullableString($payload['limitations'] ?? null)
                : null,
            'priority' => $kind === AiAnalysisKind::Remediation
                ? $this->nullableString($payload['priority'] ?? null)
                : null,
            'priority_reason' => $kind === AiAnalysisKind::Remediation
                ? $this->nullableString($payload['priorityReason'] ?? null)
                : null,
            'status' => AiAnalysisStatus::Succeeded,
            'generated_by' => $user->id,
            'generated_at' => $generatedAt,
            'is_verified' => false,
        ]);
    }

    /**
     * @param  array<string, list<array<string, mixed>>>  $incoming
     */
    private function saveChecklists(Workspace $workspace, User $user, array $incoming): void
    {
        $assessments = $this->assessmentsByClientId($workspace);

        foreach ($incoming['checklists'] as $data) {
            $assessment = $assessments[$data['assessmentId']] ?? null;

            if ($assessment === null) {
                continue;
            }

            $checklist = $this->findChecklist($workspace, $assessment, $data['id']);

            if ($checklist === null) {
                $checklist = new Checklist([
                    'assessment_id' => $assessment->id,
                    'client_id' => $data['id'],
                    'created_by' => $user->id,
                ]);
            }

            if ($checklist->trashed()) {
                $checklist->restore();
            }

            $checklist->fill([
                'client_id' => $data['id'],
                'name' => $data['name'],
            ]);
            $checklist->save();

            $existingFingerprint = $this->checklistFingerprint($this->checklistData($checklist, [$assessment->id => $data['assessmentId']]));
            $incomingFingerprint = $this->checklistFingerprint($data);

            if ($existingFingerprint === $incomingFingerprint) {
                continue;
            }

            $checklist->items()->delete();

            foreach (array_values($data['items'] ?? []) as $position => $item) {
                $checklist->items()->create([
                    'client_id' => $item['id'],
                    'label' => $item['label'],
                    'status' => $this->checklistStatus($item['status']),
                    'note' => $this->nullableString($item['note'] ?? null),
                    'position' => $position,
                    'updated_by' => $user->id,
                ]);
            }
        }
    }

    /**
     * @param  array<string, list<array<string, mixed>>>  $incoming
     */
    private function saveRecon(Workspace $workspace, array $incoming): void
    {
        $assessments = $this->assessmentsByClientId($workspace);

        foreach ($incoming['recon'] as $data) {
            $assessment = $assessments[$data['assessmentId']] ?? null;

            if ($assessment === null) {
                continue;
            }

            $entry = $this->findReconEntry($assessment, $data['id']);

            if ($entry === null) {
                $entry = new ReconEntry([
                    'assessment_id' => $assessment->id,
                    'client_id' => $data['id'],
                ]);
            }

            $entry->fill([
                'client_id' => $data['id'],
                'kind' => $this->reconKind($data['kind']),
                'host' => $this->nullableString($data['host'] ?? null),
                'port' => $this->nullableString($data['port'] ?? null),
                'protocol' => $this->nullableString($data['protocol'] ?? null),
                'state' => $this->nullableString($data['state'] ?? null),
                'service' => $this->nullableString($data['service'] ?? null),
                'product' => $this->nullableString($data['product'] ?? null),
                'version' => $this->nullableString($data['version'] ?? null),
                'value' => $data['value'],
                'source' => $data['source'],
                'collected_at' => $this->parseDate($data['collectedAt'] ?? null),
            ]);
            $entry->save();
        }
    }

    /**
     * @param  array<string, list<array<string, mixed>>>  $incoming
     */
    private function saveSnapshots(Workspace $workspace, User $user, array $incoming): void
    {
        $assessments = $this->assessmentsByClientId($workspace);

        foreach ($incoming['snapshots'] as $data) {
            $assessment = $assessments[$data['assessmentId']] ?? null;

            if ($assessment === null) {
                continue;
            }

            $snapshot = $this->findSnapshot($assessment, $data['id']);

            if ($snapshot === null) {
                $snapshot = new ScoreSnapshot([
                    'assessment_id' => $assessment->id,
                    'client_id' => $data['id'],
                    'reason' => ScoreSnapshotReason::ManualReset,
                ]);
            }

            $snapshot->fill([
                'client_id' => $data['id'],
                'score' => (int) $data['score'],
                'recorded_by' => $user->id,
                'recorded_at' => $this->parseDateTime($data['time'] ?? $data['date'] ?? null) ?? now(),
            ]);
            $snapshot->save();
        }
    }

    /**
     * @param  array<string, list<array<string, mixed>>>  $current
     * @param  array<string, list<array<string, mixed>>>  $incoming
     */
    private function deleteRemoved(Workspace $workspace, array $current, array $incoming): void
    {
        $assessments = $this->assessmentsByClientId($workspace);
        $assessmentIds = array_map(fn (Assessment $assessment): string => $assessment->id, $assessments);

        foreach (array_diff(array_keys($this->keyById($current['findings'])), array_keys($this->keyById($incoming['findings']))) as $id) {
            $finding = Finding::query()
                ->where('workspace_id', $workspace->id)
                ->where(function ($query) use ($id): void {
                    $query->where('client_id', $id)->orWhere('id', $id)->orWhere('reference', $id);
                })
                ->first();
            $finding?->delete();
        }

        foreach (array_diff(array_keys($this->keyById($current['checklists'])), array_keys($this->keyById($incoming['checklists']))) as $id) {
            $checklist = Checklist::query()
                ->whereIn('assessment_id', $assessmentIds)
                ->where(function ($query) use ($id): void {
                    $query->where('client_id', $id)->orWhere('id', $id);
                })
                ->first();

            if ($checklist !== null) {
                $checklist->items()->delete();
                $checklist->delete();
            }
        }

        foreach (array_diff(array_keys($this->keyById($current['recon'])), array_keys($this->keyById($incoming['recon']))) as $id) {
            ReconEntry::query()
                ->whereIn('assessment_id', $assessmentIds)
                ->where(function ($query) use ($id): void {
                    $query->where('client_id', $id)->orWhere('id', $id);
                })
                ->delete();
        }

        foreach (array_diff(array_keys($this->keyById($current['snapshots'])), array_keys($this->keyById($incoming['snapshots']))) as $id) {
            ScoreSnapshot::query()
                ->whereIn('assessment_id', $assessmentIds)
                ->where(function ($query) use ($id): void {
                    $query->where('client_id', $id)->orWhere('id', $id);
                })
                ->delete();
        }

        foreach (array_diff(array_keys($this->keyById($current['scans'])), array_keys($this->keyById($incoming['scans']))) as $id) {
            $scan = Scan::query()
                ->where('workspace_id', $workspace->id)
                ->where(function ($query) use ($id): void {
                    $query->where('client_id', $id)->orWhere('id', $id);
                })
                ->first();
            $scan?->delete();
        }

        foreach (array_diff(array_keys($this->keyById($current['targets'])), array_keys($this->keyById($incoming['targets']))) as $id) {
            $target = Target::query()
                ->where('workspace_id', $workspace->id)
                ->where(function ($query) use ($id): void {
                    $query->where('client_id', $id)->orWhere('id', $id);
                })
                ->first();

            if ($target !== null) {
                $target->scopes()->delete();
                $target->delete();
            }
        }

        foreach (array_diff(array_keys($this->keyById($current['assessments'])), array_keys($this->keyById($incoming['assessments']))) as $id) {
            $assessment = $this->findAssessment($workspace, $id);
            $assessment?->delete();
        }
    }

    /**
     * @param  array<string, list<array<string, mixed>>>  $current
     * @param  array<string, list<array<string, mixed>>>  $incoming
     * @param  array<string, array{added: list<string>, updated: list<string>, removed: list<string>}>  $diffs
     */
    private function logChanges(Request $request, Workspace $workspace, array $current, array $incoming, array $diffs): void
    {
        $this->logIds($request, $workspace, $diffs['assessments'], 'assessment', 'Created assessment', 'Updated assessment', 'Deleted assessment');
        $this->logIds($request, $workspace, $diffs['targets'], 'target', 'Registered target', 'Updated target', 'Deleted target');
        $this->logIds($request, $workspace, $diffs['scans'], 'scan', 'Imported scan', 'Updated scan', 'Deleted scan');
        $this->logIds($request, $workspace, $diffs['recon'], 'recon', 'Imported reconnaissance', 'Updated reconnaissance', 'Deleted reconnaissance');
        $this->logIds($request, $workspace, $diffs['checklists'], 'checklist', 'Created checklist', 'Updated checklist', 'Deleted checklist');

        $currentFindings = $this->keyById($current['findings']);
        $incomingFindings = $this->keyById($incoming['findings']);

        foreach ($diffs['findings']['added'] as $id) {
            $this->record($request, $workspace, 'finding.created', "Created finding {$id}.", $id);
        }

        foreach ($diffs['findings']['updated'] as $id) {
            $before = $currentFindings[$id];
            $after = $incomingFindings[$id];

            if ($before['status'] !== $after['status']) {
                $this->recordVerification($request, $workspace, $id, $before['status'], $after['status']);
            }

            if ($this->remediationFingerprint($before) !== $this->remediationFingerprint($after)) {
                $fixed = ($after['remediation']['status'] ?? null) === 'Fixed'
                    && ($before['remediation']['status'] ?? null) !== 'Fixed';

                $this->record(
                    $request,
                    $workspace,
                    $fixed ? 'remediation.fixed' : 'remediation.updated',
                    $fixed ? "Marked remediation for {$id} fixed." : "Updated remediation for {$id}.",
                    $id,
                );
            }

            if ($this->aiFingerprint($before) !== $this->aiFingerprint($after)) {
                $this->record($request, $workspace, 'ai.generated', "Updated AI analysis for {$id}.", $id);
            }

            if ($this->findingBaseFingerprint($before) !== $this->findingBaseFingerprint($after)) {
                $this->record($request, $workspace, 'finding.updated', "Updated finding {$id}.", $id);
            }
        }

        foreach ($diffs['findings']['removed'] as $id) {
            $this->record($request, $workspace, 'finding.deleted', "Deleted finding {$id}.", $id);
        }
    }

    /**
     * @param  array{added: list<string>, updated: list<string>, removed: list<string>}  $diff
     */
    private function logIds(
        Request $request,
        Workspace $workspace,
        array $diff,
        string $entity,
        string $createdLabel,
        string $updatedLabel,
        string $deletedLabel,
    ): void {
        foreach ($diff['added'] as $id) {
            $this->record($request, $workspace, "{$entity}.created", "{$createdLabel} {$id}.", $id);
        }

        foreach ($diff['updated'] as $id) {
            $this->record($request, $workspace, "{$entity}.updated", "{$updatedLabel} {$id}.", $id);
        }

        foreach ($diff['removed'] as $id) {
            $this->record($request, $workspace, "{$entity}.deleted", "{$deletedLabel} {$id}.", $id);
        }
    }

    private function recordVerification(Request $request, Workspace $workspace, string $id, string $before, string $after): void
    {
        match ($after) {
            'Confirmed' => $this->record($request, $workspace, 'finding.confirmed', "Confirmed finding {$id}.", $id),
            'Rejected' => $this->record($request, $workspace, 'finding.rejected', "Rejected finding {$id}.", $id),
            default => $this->record($request, $workspace, 'finding.reset_pending', "Reset finding {$id} to pending.", $id),
        };
    }

    private function record(Request $request, Workspace $workspace, string $action, string $description, string $object): void
    {
        $this->activity->record(
            $request,
            $workspace,
            $action,
            $description,
            null,
            ['object' => $object],
        );
    }

    private function findAssessment(Workspace $workspace, string $clientId): ?Assessment
    {
        return Assessment::query()
            ->withTrashed()
            ->where('workspace_id', $workspace->id)
            ->where(function ($query) use ($clientId): void {
                $query->where('client_id', $clientId)
                    ->orWhere('id', $clientId)
                    ->orWhere('reference', $clientId);
            })
            ->first();
    }

    /**
     * @return array<string, Assessment>
     */
    private function assessmentsByClientId(Workspace $workspace): array
    {
        return Assessment::query()
            ->where('workspace_id', $workspace->id)
            ->get()
            ->mapWithKeys(fn (Assessment $assessment): array => [$this->clientId($assessment) => $assessment])
            ->all();
    }

    private function findTarget(Workspace $workspace, Assessment $assessment, string $clientId): ?Target
    {
        return Target::query()
            ->withTrashed()
            ->where('workspace_id', $workspace->id)
            ->where('assessment_id', $assessment->id)
            ->where(function ($query) use ($clientId): void {
                $query->where('client_id', $clientId)->orWhere('id', $clientId);
            })
            ->first();
    }

    private function findScan(Workspace $workspace, string $clientId): ?Scan
    {
        return Scan::query()
            ->withTrashed()
            ->where('workspace_id', $workspace->id)
            ->where(function ($query) use ($clientId): void {
                $query->where('client_id', $clientId)->orWhere('id', $clientId);
            })
            ->first();
    }

    private function findFinding(Workspace $workspace, Assessment $assessment, string $clientId): ?Finding
    {
        return Finding::query()
            ->withTrashed()
            ->where('workspace_id', $workspace->id)
            ->where('assessment_id', $assessment->id)
            ->where(function ($query) use ($clientId): void {
                $query->where('client_id', $clientId)
                    ->orWhere('id', $clientId)
                    ->orWhere('reference', $clientId);
            })
            ->first();
    }

    private function findChecklist(Workspace $workspace, Assessment $assessment, string $clientId): ?Checklist
    {
        return Checklist::query()
            ->withTrashed()
            ->where('assessment_id', $assessment->id)
            ->where(function ($query) use ($clientId): void {
                $query->where('client_id', $clientId)->orWhere('id', $clientId);
            })
            ->first();
    }

    private function findReconEntry(Assessment $assessment, string $clientId): ?ReconEntry
    {
        return ReconEntry::query()
            ->where('assessment_id', $assessment->id)
            ->where(function ($query) use ($clientId): void {
                $query->where('client_id', $clientId)->orWhere('id', $clientId);
            })
            ->first();
    }

    private function findSnapshot(Assessment $assessment, string $clientId): ?ScoreSnapshot
    {
        return ScoreSnapshot::query()
            ->where('assessment_id', $assessment->id)
            ->where(function ($query) use ($clientId): void {
                $query->where('client_id', $clientId)->orWhere('id', $clientId);
            })
            ->first();
    }

    private function assessmentStatus(string $label): AssessmentStatus
    {
        return match ($label) {
            'Queued' => AssessmentStatus::Queued,
            'Running' => AssessmentStatus::Running,
            'Completed' => AssessmentStatus::Completed,
            'Failed' => AssessmentStatus::Failed,
            default => AssessmentStatus::Draft,
        };
    }

    private function findingSeverity(string $label): FindingSeverity
    {
        return match ($label) {
            'Critical' => FindingSeverity::Critical,
            'High' => FindingSeverity::High,
            'Medium' => FindingSeverity::Medium,
            'Low' => FindingSeverity::Low,
            default => FindingSeverity::Informational,
        };
    }

    private function findingStatus(string $label): FindingStatus
    {
        return match ($label) {
            'Confirmed' => FindingStatus::Confirmed,
            'Rejected' => FindingStatus::Rejected,
            default => FindingStatus::Pending,
        };
    }

    private function findingSource(string $label): FindingSource
    {
        return match ($label) {
            'OWASP ZAP' => FindingSource::Zap,
            'Nmap' => FindingSource::Nmap,
            'Burp' => FindingSource::Burp,
            'Nuclei' => FindingSource::Nuclei,
            'SSLyze' => FindingSource::Sslyze,
            default => FindingSource::Assessor,
        };
    }

    /**
     * @param  array<string, mixed>  $data
     */
    private function findingSourceKey(array $data): ?string
    {
        $pluginId = $this->nullableString($data['pluginId'] ?? null);

        if ($pluginId === null) {
            return null;
        }

        return hash('sha256', $pluginId.'::'.(string) ($data['endpoint'] ?? ''));
    }

    private function scanTool(string $label): ScanTool
    {
        return match ($label) {
            'Nmap' => ScanTool::Nmap,
            'Burp' => ScanTool::Burp,
            'Nuclei' => ScanTool::Nuclei,
            'SSLyze' => ScanTool::Sslyze,
            default => ScanTool::Zap,
        };
    }

    private function scanStatus(string $status): ScanStatus
    {
        return match ($status) {
            'running' => ScanStatus::Running,
            'completed' => ScanStatus::Completed,
            'failed' => ScanStatus::Failed,
            default => ScanStatus::Pending,
        };
    }

    private function remediationStatus(string $label): RemediationStatus
    {
        return match ($label) {
            'In progress' => RemediationStatus::InProgress,
            'Ready for retest' => RemediationStatus::ReadyForRetest,
            'Fixed' => RemediationStatus::Fixed,
            default => RemediationStatus::Open,
        };
    }

    private function checklistStatus(string $label): ChecklistItemStatus
    {
        return match ($label) {
            'Passed' => ChecklistItemStatus::Passed,
            'Failed' => ChecklistItemStatus::Failed,
            'Not applicable' => ChecklistItemStatus::NotApplicable,
            default => ChecklistItemStatus::NotTested,
        };
    }

    private function reconKind(string $kind): ReconKind
    {
        return match ($kind) {
            'dns' => ReconKind::Dns,
            'port' => ReconKind::Port,
            default => ReconKind::Host,
        };
    }

    private function nullableString(mixed $value): ?string
    {
        if ($value === null) {
            return null;
        }

        $value = trim((string) $value);

        return $value === '' ? null : $value;
    }

    /**
     * @return list<string>
     */
    private function stringList(mixed $value): array
    {
        if (! is_array($value)) {
            return [];
        }

        $items = [];

        foreach ($value as $item) {
            if (! is_scalar($item)) {
                continue;
            }

            $item = trim((string) $item);

            if ($item !== '') {
                $items[] = $item;
            }
        }

        return array_values(array_unique($items));
    }

    /**
     * @return list<string>
     */
    private function sortedStringList(mixed $value): array
    {
        $items = $this->stringList($value);
        sort($items);

        return $items;
    }

    private function parseDate(mixed $value): ?Carbon
    {
        $value = $this->nullableString($value);

        if ($value === null) {
            return null;
        }

        try {
            return Carbon::parse($value)->startOfDay();
        } catch (Throwable) {
            return null;
        }
    }

    private function parseDateTime(mixed $value): ?Carbon
    {
        $value = $this->nullableString($value);

        if ($value === null) {
            return null;
        }

        try {
            return Carbon::parse($value);
        } catch (Throwable) {
            return null;
        }
    }

    /**
     * @return array{0: ?Carbon, 1: ?Carbon}
     */
    private function periodBounds(?string $datesLabel): array
    {
        $datesLabel = $this->nullableString($datesLabel);

        if ($datesLabel === null) {
            return [null, null];
        }

        if (preg_match('/^(\d{4}-\d{2}-\d{2})\s*(?:→|->|–|—|-|to)\s*(\d{4}-\d{2}-\d{2})$/i', $datesLabel, $matches) !== 1) {
            return [null, null];
        }

        return [$this->parseDate($matches[1]), $this->parseDate($matches[2])];
    }

    /**
     * @param  array<string, mixed>  $assessment
     */
    private function assessmentFingerprint(array $assessment): string
    {
        return $this->fingerprint([
            'id' => $assessment['id'],
            'name' => $assessment['name'],
            'targetId' => $this->nullableString($assessment['targetId'] ?? null),
            'status' => $assessment['status'],
            'created' => $assessment['created'],
            'updated' => $assessment['updated'],
            'assessor' => $assessment['assessor'],
            'dates' => $this->nullableString($assessment['dates'] ?? null),
        ]);
    }

    /**
     * @param  array<string, mixed>  $target
     */
    private function targetFingerprint(array $target): string
    {
        return $this->fingerprint([
            'id' => $target['id'],
            'assessmentId' => $target['assessmentId'],
            'name' => $target['name'],
            'url' => $target['url'],
            'domain' => $target['domain'],
            'authorizedIps' => $this->sortedStringList($target['authorizedIps'] ?? []),
            'ports' => $this->nullableString($target['ports'] ?? null),
            'includedEndpoints' => $this->sortedStringList($target['includedEndpoints'] ?? []),
            'exclusions' => $this->sortedStringList($target['exclusions'] ?? []),
            'authorizationReference' => $target['authorizationReference'] ?? '',
            'validFrom' => $this->nullableString($target['validFrom'] ?? null),
            'validUntil' => $this->nullableString($target['validUntil'] ?? null),
        ]);
    }

    /**
     * @param  array<string, mixed>  $scan
     */
    private function scanFingerprint(array $scan): string
    {
        return $this->fingerprint([
            'id' => $scan['id'],
            'assessmentId' => $scan['assessmentId'],
            'targetName' => $this->nullableString($scan['targetName'] ?? null),
            'tool' => $scan['tool'],
            'status' => $scan['status'],
            'sourceFile' => $this->nullableString($scan['sourceFile'] ?? null),
            'importedAt' => $scan['importedAt'],
            'alertCount' => (int) $scan['alertCount'],
            'findingCount' => (int) $scan['findingCount'],
            'hostCount' => (int) $scan['hostCount'],
            'openPortCount' => (int) $scan['openPortCount'],
            'issueCount' => in_array($scan['tool'], ['Nuclei', 'SSLyze'], true) ? (int) ($scan['issueCount'] ?? $scan['findingCount'] ?? 0) : null,
            'rawOutput' => hash('sha256', (string) ($scan['rawOutput'] ?? '')),
        ]);
    }

    /**
     * @param  array<string, mixed>  $entry
     */
    private function reconFingerprint(array $entry): string
    {
        return $this->fingerprint([
            'id' => $entry['id'],
            'assessmentId' => $entry['assessmentId'],
            'kind' => $entry['kind'],
            'host' => $this->nullableString($entry['host'] ?? null),
            'port' => $this->nullableString($entry['port'] ?? null),
            'protocol' => $this->nullableString($entry['protocol'] ?? null),
            'state' => $this->nullableString($entry['state'] ?? null),
            'service' => $this->nullableString($entry['service'] ?? null),
            'product' => $this->nullableString($entry['product'] ?? null),
            'version' => $this->nullableString($entry['version'] ?? null),
            'value' => $entry['value'],
            'source' => $entry['source'],
            'collectedAt' => $entry['collectedAt'],
        ]);
    }

    /**
     * @param  array<string, mixed>  $finding
     */
    private function findingFingerprint(array $finding): string
    {
        return $this->fingerprint([
            'base' => $this->findingBaseFingerprint($finding),
            'status' => $finding['status'],
            'verdictNote' => $this->nullableString($finding['verdictNote'] ?? null),
            'remediation' => $this->remediationFingerprint($finding),
            'ai' => $this->aiFingerprint($finding),
        ]);
    }

    /**
     * @param  array<string, mixed>  $finding
     */
    private function findingBaseFingerprint(array $finding): string
    {
        return $this->fingerprint([
            'id' => $finding['id'],
            'assessmentId' => $finding['assessmentId'],
            'severity' => $finding['severity'],
            'title' => $finding['title'],
            'endpoint' => $finding['endpoint'],
            'source' => $finding['source'],
            'date' => $finding['date'],
            'evidence' => $finding['evidence'] ?? '',
            'description' => $this->nullableString($finding['description'] ?? null),
            'confidence' => $this->nullableString($finding['confidence'] ?? null),
            'reference' => $this->nullableString($finding['reference'] ?? null),
            'fix' => $this->nullableString($finding['fix'] ?? null),
            'impact' => $this->nullableString($finding['impact'] ?? null),
            'pluginId' => $this->nullableString($finding['pluginId'] ?? null),
            'cweid' => $this->nullableString($finding['cweid'] ?? null),
            'method' => $this->nullableString($finding['method'] ?? null),
            'url' => $this->nullableString($finding['url'] ?? null),
            'param' => $this->nullableString($finding['param'] ?? null),
        ]);
    }

    /**
     * @param  array<string, mixed>  $finding
     */
    private function remediationFingerprint(array $finding): string
    {
        $remediation = $finding['remediation'] ?? null;

        if (! is_array($remediation)) {
            return $this->fingerprint(null);
        }

        return $this->fingerprint([
            'owner' => $this->nullableString($remediation['owner'] ?? null),
            'dueDate' => $this->nullableString($remediation['dueDate'] ?? null),
            'status' => $remediation['status'] ?? 'Open',
            'retestNote' => $this->nullableString($remediation['retestNote'] ?? null),
        ]);
    }

    /**
     * @param  array<string, mixed>  $finding
     */
    private function aiFingerprint(array $finding): string
    {
        return $this->fingerprint([
            'ai' => $this->nullableString($finding['ai'] ?? null),
            'aiAnalysis' => $finding['aiAnalysis'] ?? null,
            'aiRemediation' => $finding['aiRemediation'] ?? null,
            'aiModel' => $this->nullableString($finding['aiModel'] ?? null),
            'aiGeneratedAt' => $this->nullableString($finding['aiGeneratedAt'] ?? null),
        ]);
    }

    /**
     * @param  array<string, mixed>  $checklist
     */
    private function checklistFingerprint(array $checklist): string
    {
        $items = [];

        foreach ($checklist['items'] ?? [] as $item) {
            $items[] = [
                'id' => $item['id'],
                'label' => $item['label'],
                'status' => $item['status'],
                'note' => $this->nullableString($item['note'] ?? null),
            ];
        }

        return $this->fingerprint([
            'id' => $checklist['id'],
            'assessmentId' => $checklist['assessmentId'],
            'name' => $checklist['name'],
            'items' => $items,
        ]);
    }

    /**
     * @param  array<string, mixed>  $snapshot
     */
    private function snapshotFingerprint(array $snapshot): string
    {
        return $this->fingerprint([
            'id' => $snapshot['id'],
            'assessmentId' => $snapshot['assessmentId'],
            'date' => $snapshot['date'],
            'time' => $snapshot['time'],
            'score' => (int) $snapshot['score'],
        ]);
    }

    private function fingerprint(mixed $value): string
    {
        return json_encode($this->canonicalize($value), JSON_THROW_ON_ERROR | JSON_UNESCAPED_SLASHES | JSON_UNESCAPED_UNICODE);
    }

    private function canonicalize(mixed $value): mixed
    {
        if (! is_array($value)) {
            return $value;
        }

        if (array_is_list($value)) {
            return array_map(fn (mixed $item): mixed => $this->canonicalize($item), $value);
        }

        ksort($value);

        return array_map(fn (mixed $item): mixed => $this->canonicalize($item), $value);
    }
}
