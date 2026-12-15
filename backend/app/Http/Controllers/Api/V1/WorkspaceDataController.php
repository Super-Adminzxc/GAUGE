<?php

namespace App\Http\Controllers\Api\V1;

use App\Http\Controllers\Controller;
use App\Http\Requests\SyncWorkspaceDataRequest;
use App\Models\User;
use App\Models\Workspace;
use App\Services\Workspaces\WorkspaceDataService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

class WorkspaceDataController extends Controller
{
    public function __construct(
        private readonly WorkspaceDataService $data,
    ) {}

    public function show(Request $request): JsonResponse
    {
        $workspace = $request->attributes->get('workspace');
        abort_unless($workspace instanceof Workspace, 403);

        $user = $request->user();

        return response()->json([
            'data' => $this->data->load($workspace, $user instanceof User ? $user : null),
        ]);
    }

    public function update(SyncWorkspaceDataRequest $request): JsonResponse
    {
        $workspace = $request->attributes->get('workspace');
        $user = $request->user();
        abort_unless($workspace instanceof Workspace && $user instanceof User, 403);

        return response()->json([
            'data' => $this->data->sync($workspace, $user, $request, $request->validated()),
        ]);
    }
}
