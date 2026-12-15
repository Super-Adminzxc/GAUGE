<?php

namespace App\Http\Controllers\Api\V1;

use App\Http\Controllers\Controller;
use App\Http\Requests\StartZapScanRequest;
use App\Http\Resources\ScanResource;
use App\Models\Workspace;
use App\Services\Scanning\ScanDispatcher;
use App\Services\Scanning\ScanScopeValidator;
use App\Services\Scanning\ScanStore;
use App\Services\Scanning\ZapScanner;
use App\Services\Workspaces\ActivityLogger;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Http\Response;
use Throwable;

class ScanController extends Controller
{
    public function __construct(
        private readonly ScanStore $scans,
        private readonly ScanScopeValidator $scope,
        private readonly ScanDispatcher $dispatcher,
        private readonly ZapScanner $zap,
        private readonly ActivityLogger $activity,
    ) {}

    public function health(): JsonResponse
    {
        $zap = $this->zap->health();

        return response()->json([
            'ok' => $zap['installed'],
            'zap' => $zap,
        ]);
    }

    public function store(StartZapScanRequest $request): JsonResponse
    {
        $data = $request->validated();
        $url = (string) $data['url'];
        $target = is_array($data['target'] ?? null) ? $data['target'] : [];
        $profile = (string) ($data['profile'] ?? 'baseline');
        $workspace = $request->attributes->get('workspace');

        $this->scope->validate($url, $target);

        if ($profile === 'full' && ! (bool) config('scanner.zap.allow_active_scan', false)) {
            return response()->json([
                'message' => 'Active scanning is disabled on this server.',
                'errors' => [
                    'profile' => ['Set ZAP_ALLOW_ACTIVE=true on the backend to enable full scans.'],
                ],
            ], 422);
        }

        $job = $this->scans->create([
            'workspace_id' => $workspace instanceof Workspace ? $workspace->id : null,
            'url' => $url,
            'profile' => $profile,
            'assessment_id' => $data['assessment_id'] ?? null,
            'target_id' => $data['target_id'] ?? null,
            'target_name' => $target['name'] ?? null,
            'target' => $target,
            'requested_by' => $request->ip(),
            'requested_at' => now()->toIso8601String(),
        ]);

        if ($workspace instanceof Workspace) {
            $this->activity->record(
                $request,
                $workspace,
                'scan.started',
                "Started ZAP {$profile} scan {$job['id']}.",
                null,
                ['tool' => 'zap', 'scan_id' => $job['id'], 'url' => $url, 'profile' => $profile],
            );
        }

        try {
            $this->dispatcher->dispatch($job['id']);
        } catch (Throwable $exception) {
            $this->scans->update($job['id'], [
                'status' => 'failed',
                'message' => 'Could not start the scan worker.',
                'error' => $exception->getMessage(),
                'finished_at' => now()->toIso8601String(),
            ]);

            return response()->json([
                'message' => 'Could not start the scan worker.',
                'error' => $exception->getMessage(),
            ], 500);
        }

        $status = $this->scans->status($job['id']) ?? $job['status'];

        return response()->json(['data' => new ScanResource($status)], 202);
    }

    public function show(Request $request, string $id): JsonResponse
    {
        $status = $this->scans->status($id);

        if ($status === null || ! $this->belongsToWorkspace($request, $status)) {
            return response()->json(['message' => 'Scan not found.'], 404);
        }

        return response()->json(['data' => new ScanResource($status)]);
    }

    public function report(Request $request, string $id): Response|JsonResponse
    {
        $status = $this->scans->status($id);

        if ($status === null || ! $this->belongsToWorkspace($request, $status)) {
            return response()->json(['message' => 'Scan not found.'], 404);
        }

        $report = $this->scans->report($id);

        if ($report === null) {
            return response()->json(['message' => 'The scan report is not ready.'], 409);
        }

        return response($report, 200, [
            'Content-Type' => 'application/json',
            'Content-Disposition' => 'inline; filename="gauge-zap-'.$id.'.json"',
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
