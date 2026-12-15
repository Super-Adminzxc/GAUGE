<?php

namespace App\Http\Controllers\Api\V1;

use App\Enums\MemberStatus;
use App\Http\Controllers\Controller;
use App\Http\Requests\StoreWorkspaceInvitationRequest;
use App\Models\Role;
use App\Models\User;
use App\Models\Workspace;
use App\Models\WorkspaceInvitation;
use App\Models\WorkspaceMember;
use App\Notifications\WorkspaceInvitationNotification;
use App\Services\Workspaces\ActivityLogger;
use Illuminate\Http\JsonResponse;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Notification;
use Illuminate\Support\Str;

class WorkspaceInvitationController extends Controller
{
    public function __construct(
        private readonly ActivityLogger $activity,
    ) {}

    public function store(StoreWorkspaceInvitationRequest $request, Workspace $workspace): JsonResponse
    {
        /** @var User $user */
        $user = $request->user();

        $this->authorize('inviteMember', $workspace);

        $email = Str::lower(trim((string) $request->validated('email')));

        $alreadyMember = WorkspaceMember::query()
            ->where('workspace_id', $workspace->id)
            ->whereHas('user', fn ($query) => $query->where('email', $email))
            ->where('status', MemberStatus::Active)
            ->exists();

        if ($alreadyMember) {
            return response()->json([
                'message' => 'That person is already a member of this workspace.',
            ], 422);
        }

        $role = Role::query()->where('key', $request->validated('role'))->firstOrFail();
        $plainToken = Str::random(64);

        $invitation = DB::transaction(function () use ($workspace, $email, $role, $user, $plainToken): WorkspaceInvitation {
            WorkspaceInvitation::query()
                ->where('workspace_id', $workspace->id)
                ->where('email', $email)
                ->whereNull('accepted_at')
                ->delete();

            return WorkspaceInvitation::query()->create([
                'workspace_id' => $workspace->id,
                'email' => $email,
                'role_id' => $role->id,
                'token_hash' => WorkspaceInvitation::hashToken($plainToken),
                'invited_by' => $user->id,
                'expires_at' => now()->addDays(7),
            ]);
        });

        $invitation->load(['workspace', 'role', 'inviter']);

        $this->activity->record(
            $request,
            $workspace,
            'member.invited',
            "Invited {$email} as {$role->key}.",
            $invitation,
            ['email' => $email, 'role' => $role->key],
        );

        Notification::route('mail', $email)
            ->notify(new WorkspaceInvitationNotification($invitation, $plainToken));

        return response()->json([
            'message' => 'Invitation sent.',
            'data' => [
                'email' => $email,
                'role' => $role->key,
                'expires_at' => $invitation->expires_at,
            ],
        ], 202);
    }
}
