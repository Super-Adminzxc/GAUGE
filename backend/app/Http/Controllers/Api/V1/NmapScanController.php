<?php

namespace App\Http\Controllers\Api\V1;

use App\Http\Controllers\Controller;
use App\Http\Requests\StartNmapScanRequest;
use App\Http\Resources\NmapScanResource;
use App\Services\Scanning\NmapScanDispatcher;
use App\Services\Scanning\NmapScanner;
use App\Services\Scanning\NmapScanStore;
use App\Services\Scanning\ScanScopeValidator;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Response;
use Throwable;

class NmapScanController extends Controller
{
    public function __construct(
        private readonly NmapScanStore $scans,
        private readonly ScanScopeValidator $scope,
        private readonly NmapScanDispatcher $dispatcher,
        private readonly NmapScanner $nmap,
    ) {}

    public function health(): JsonResponse
    {
        $nmap = $this->nmap->health();

        return response()->json([
            'ok' => $nmap['installed'],
            'nmap' => $nmap,
        ]);
    }

    public function store(StartNmapScanRequest $request): JsonResponse
    {
        $data = $request->validated();
        $url = (string) $data['url'];
        $target = is_array($data['target'] ?? null) ? $data['target'] : [];

        $this->scope->validate($url, $target);

        $job = $this->scans->create([
            'url' => $url,
            'assessment_id' => $data['assessment_id'] ?? null,
            'target_id' => $data['target_id'] ?? null,
            'target_name' => $target['name'] ?? null,
            'target' => $target,
            'confirm_authorized' => (bool) $data['confirm_authorized'],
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

        return response()->json(['data' => new NmapScanResource($status)], 202);
    }

    public function show(string $id): JsonResponse
    {
        $status = $this->scans->status($id);

        if ($status === null) {
            return response()->json(['message' => 'Scan not found.'], 404);
        }

        return response()->json(['data' => new NmapScanResource($status)]);
    }

    public function report(string $id): Response|JsonResponse
    {
        $status = $this->scans->status($id);

        if ($status === null) {
            return response()->json(['message' => 'Scan not found.'], 404);
        }

        if (($status['status'] ?? null) !== 'completed' || ($status['report_available'] ?? false) !== true) {
            return response()->json(['message' => 'The scan report is not ready.'], 409);
        }

        $report = $this->scans->reportXml($id);

        if ($report === null) {
            return response()->json(['message' => 'The scan report is not ready.'], 409);
        }

        return response($report, 200, [
            'Content-Type' => 'application/xml',
            'Content-Disposition' => 'inline; filename="gauge-nmap-'.$id.'.xml"',
        ]);
    }
}
