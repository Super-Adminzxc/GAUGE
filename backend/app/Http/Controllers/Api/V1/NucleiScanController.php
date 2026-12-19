<?php

namespace App\Http\Controllers\Api\V1;

use App\Http\Controllers\Controller;
use App\Http\Requests\StartNucleiScanRequest;
use App\Http\Resources\NucleiScanResource;
use App\Models\Workspace;
use App\Services\Scanning\NucleiScanDispatcher;
use App\Services\Scanning\NucleiScanner;
use App\Services\Scanning\NucleiScanStore;
use App\Services\Scanning\ScanScopeValidator;
use App\Services\Workspaces\ActivityLogger;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Http\Response;
use Throwable;

class NucleiScanController extends Controller
{
    public function __construct(
        private readonly NucleiScanStore $scans,
        private readonly ScanScopeValidator $scope,
        private readonly NucleiScanDispatcher $dispatcher,
        private readonly NucleiScanner $nuclei,
        private readonly ActivityLogger $activity,
    ) {}

    public function health(): JsonResponse
    {
        $nuclei = $this->nuclei->health();

        return response()->json([
            'ok' => $nuclei['installed'],
            'nuclei' => $nuclei,
        ]);
    }

    public function store(StartNucleiScanRequest $request): JsonResponse
    {
        $data = $request->validated();
        $url = (string) $data['url'];
        $profile = (string) ($data['profile'] ?? 'safe');
        $target = is_array($data['target'] ?? null) ? $data['target'] : [];
        $workspace = $request->attributes->get('workspace');

        $this->scope->validate($url, $target, 'scanner.nuclei.allow_private_targets');

        $job = $this->scans->create([
            'workspace_id' => $workspace instanceof Workspace ? $workspace->id : null,
            'url' => $url,
            'profile' => $profile,
            'assessment_id' => $data['assessment_id'] ?? null,
            'target_id' => $data['target_id'] ?? null,
            'target_name' => $target['name'] ?? null,
            'target' => $target,
            'confirm_authorized' => (bool) $data['confirm_authorized'],
            'requested_at' => now()->toIso8601String(),
        ]);

        if ($workspace instanceof Workspace) {
            $this->activity->record(
                $request,
                $workspace,
                'scan.started',
                "Started Nuclei scan {$job['id']}.",
                null,
                ['tool' => 'nuclei', 'scan_id' => $job['id'], 'profile' => $profile],
            );
        }

        try {
            $this->dispatcher->dispatch($job['id']);
        } catch (Throwable $exception) {
            $this->scans->update($job['id'], [
                'status' => 'failed',
                'progress' => 100,
                'message' => 'Could not start the scan worker.',
                'error' => $exception->getMessage(),
                'report_available' => false,
                'finished_at' => now()->toIso8601String(),
            ]);

            return response()->json([
                'message' => 'Could not start the scan worker.',
                'error' => $exception->getMessage(),
            ], 500);
        }

        $status = $this->scans->status($job['id']) ?? $job['status'];

        return response()->json(['data' => new NucleiScanResource($status)], 202);
    }

    public function show(Request $request, string $id): JsonResponse
    {
        $status = $this->scans->status($id);

        if ($status === null || ! $this->belongsToWorkspace($request, $status)) {
            return response()->json(['message' => 'Scan not found.'], 404);
        }

        return response()->json(['data' => new NucleiScanResource($status)]);
    }

    public function report(Request $request, string $id): Response|JsonResponse
    {
        $status = $this->scans->status($id);

        if ($status === null || ! $this->belongsToWorkspace($request, $status)) {
            return response()->json(['message' => 'Scan not found.'], 404);
        }

        if (($status['status'] ?? null) !== 'completed' || ($status['report_available'] ?? false) !== true) {
            return response()->json(['message' => 'The scan report is not ready.'], 409);
        }

        $report = $this->scans->reportJsonl($id);

        if ($report === null) {
            return response()->json(['message' => 'The scan report is not ready.'], 409);
        }

        return response($report, 200, [
            'Content-Type' => 'application/x-ndjson',
            'Content-Disposition' => 'inline; filename="gauge-nuclei-'.$id.'.jsonl"',
        ]);
    }

    /**
     * @param  array<string, mixed>  $status
     */
    private function belongsToWorkspace(Request $request, array $status): bool
    {
        $workspace = $request->attributes->get('workspace');

        return $workspace instanceof Workspace
            && ($status['workspace_id'] ?? null) === $workspace->id;
    }
}
