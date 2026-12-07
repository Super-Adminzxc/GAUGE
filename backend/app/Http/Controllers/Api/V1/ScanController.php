<?php

namespace App\Http\Controllers\Api\V1;

use App\Http\Controllers\Controller;
use App\Http\Requests\StartZapScanRequest;
use App\Http\Resources\ScanResource;
use App\Services\Scanning\ScanDispatcher;
use App\Services\Scanning\ScanScopeValidator;
use App\Services\Scanning\ScanStore;
use App\Services\Scanning\ZapScanner;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Response;
use Throwable;

class ScanController extends Controller
{
    public function __construct(
        private readonly ScanStore $scans,
        private readonly ScanScopeValidator $scope,
        private readonly ScanDispatcher $dispatcher,
        private readonly ZapScanner $zap,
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
            'url' => $url,
            'profile' => $profile,
            'assessment_id' => $data['assessment_id'] ?? null,
            'target_id' => $data['target_id'] ?? null,
            'target_name' => $target['name'] ?? null,
            'target' => $target,
            'requested_by' => $request->ip(),
            'requested_at' => now()->toIso8601String(),
        ]);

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

    public function show(string $id): JsonResponse
    {
        $status = $this->scans->status($id);

        if ($status === null) {
            return response()->json(['message' => 'Scan not found.'], 404);
        }

        return response()->json(['data' => new ScanResource($status)]);
    }

    public function report(string $id): Response|JsonResponse
    {
        $status = $this->scans->status($id);

        if ($status === null) {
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
}
