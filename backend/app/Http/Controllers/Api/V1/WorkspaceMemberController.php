<?php

namespace App\Http\Controllers\Api\V1;

use App\Http\Controllers\Controller;
use App\Http\Requests\UpdateWorkspaceMemberRequest;
use App\Http\Resources\WorkspaceMemberResource;
use App\Models\Role;
use App\Models\Workspace;
use App\Models\WorkspaceMember;
use App\Services\Workspaces\ActivityLogger;
use App\Services\Workspaces\WorkspaceMembershipService;
use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\AnonymousResourceCollection;
use Illuminate\Http\Response;

class WorkspaceMemberController extends Controller
{
    public function __construct(
        private readonly WorkspaceMembershipService $members,
        private readonly ActivityLogger $activity,
    ) {}

    public function index(Workspace $workspace): AnonymousResourceCollection
    {
        $this->authorize('viewAny', [WorkspaceMember::class, $workspace]);

        $members = $workspace->members()
            ->with(['user', 'role'])
            ->orderByDesc('status')
            ->orderBy('joined_at')
            ->get();

        return WorkspaceMemberResource::collection($members);
    }

    public function update(UpdateWorkspaceMemberRequest $request, Workspace $workspace, WorkspaceMember $member): WorkspaceMemberResource
    {
        $this->ensureMemberBelongsToWorkspace($workspace, $member);
        $this->authorize('updateRole', $member);

        $role = Role::query()->where('key', $request->validated('role'))->firstOrFail();
        $previousRole = $member->role->key;
        $updated = $this->members->updateRole($member, $role);

        $this->activity->record(
            $request,
            $workspace,
            'member.role_updated',
            "Changed {$updated->user->name}'s role from {$previousRole} to {$role->key}.",
            $updated,
            ['user_id' => $updated->user_id, 'from' => $previousRole, 'to' => $role->key],
        );

        return WorkspaceMemberResource::make($updated);
    }

    public function destroy(Request $request, Workspace $workspace, WorkspaceMember $member): Response
    {
        $this->ensureMemberBelongsToWorkspace($workspace, $member);
        $this->authorize('remove', $member);

        $removed = $this->members->remove($member);

        $this->activity->record(
            $request,
            $workspace,
            'member.removed',
            "Removed {$removed->user->name} from the workspace.",
            $removed,
            ['user_id' => $removed->user_id, 'role' => $removed->role->key],
        );

        return response()->noContent();
    }

    private function ensureMemberBelongsToWorkspace(Workspace $workspace, WorkspaceMember $member): void
    {
        abort_unless($member->workspace_id === $workspace->id, 404);
    }
}
