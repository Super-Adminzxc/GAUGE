<?php

namespace App\Http\Controllers\Api\V1\Auth;

use App\Enums\MemberStatus;
use App\Enums\UserStatus;
use App\Http\Controllers\Controller;
use App\Http\Requests\Auth\AcceptInvitationRequest;
use App\Models\AuthEvent;
use App\Models\User;
use App\Models\WorkspaceInvitation;
use App\Models\WorkspaceMember;
use App\Services\Auth\AuthEventLogger;
use App\Services\Auth\AuthSessionPayload;
use App\Services\Workspaces\ActivityLogger;
use Illuminate\Http\JsonResponse;
use Illuminate\Support\Facades\Auth;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Hash;
use Illuminate\Support\Str;
use Illuminate\Validation\ValidationException;

class InvitationController extends Controller
{
    public function __construct(
        private readonly AuthEventLogger $events,
        private readonly AuthSessionPayload $payload,
        private readonly ActivityLogger $activity,
    ) {}

    public function show(string $token): JsonResponse
    {
        $invitation = $this->findInvitation($token);

        if ($invitation === null) {
            return response()->json(['message' => 'This invitation is invalid.'], 404);
        }

        if ($invitation->isAccepted()) {
            return response()->json(['message' => 'This invitation has already been accepted.'], 409);
        }

        if ($invitation->isExpired()) {
            return response()->json(['message' => 'This invitation has expired.'], 410);
        }

        return response()->json([
            'data' => [
                'email' => $invitation->email,
                'workspace' => [
                    'id' => $invitation->workspace->id,
                    'name' => $invitation->workspace->name,
                ],
                'role' => [
                    'key' => $invitation->role->key,
                    'name' => $invitation->role->name,
                ],
                'expires_at' => $invitation->expires_at,
            ],
        ]);
    }

    public function accept(AcceptInvitationRequest $request, string $token): JsonResponse
    {
        $invitation = $this->findInvitation($token);

        if ($invitation === null) {
            return response()->json(['message' => 'This invitation is invalid.'], 404);
        }

        if ($invitation->isAccepted()) {
            return response()->json(['message' => 'This invitation has already been accepted.'], 409);
        }

        if ($invitation->isExpired()) {
            return response()->json(['message' => 'This invitation has expired.'], 410);
        }

        /** @var User|null $user */
        $user = $request->user();
        $createdUser = false;

        if ($user !== null) {
            if (! hash_equals(Str::lower($user->email), Str::lower($invitation->email))) {
                return response()->json([
                    'message' => 'This invitation was sent to a different email address.',
                ], 403);
            }

            if (! $user->isActive()) {
                return response()->json(['message' => 'This account is not active.'], 403);
            }
        } else {
            if (User::query()->where('email', $invitation->email)->exists()) {
                throw ValidationException::withMessages([
                    'email' => ['An account already exists for this email. Sign in to accept the invitation.'],
                ]);
            }

            $user = User::query()->create([
                'name' => (string) $request->validated('name'),
                'email' => $invitation->email,
                'password' => Hash::make((string) $request->validated('password')),
                'status' => UserStatus::Active,
                'password_changed_at' => now(),
            ]);

            $user->forceFill(['email_verified_at' => now()])->save();

            $createdUser = true;
        }

        $existingMembership = WorkspaceMember::query()
            ->where('workspace_id', $invitation->workspace_id)
            ->where('user_id', $user->id)
            ->first();

        if ($existingMembership !== null && $existingMembership->isActive()) {
            return response()->json([
                'message' => 'You are already a member of this workspace.',
                'workspace_id' => $invitation->workspace_id,
            ], 409);
        }

        $membership = DB::transaction(function () use ($invitation, $user): WorkspaceMember {
            $membership = WorkspaceMember::query()->updateOrCreate(
                [
                    'workspace_id' => $invitation->workspace_id,
                    'user_id' => $user->id,
                ],
                [
                    'role_id' => $invitation->role_id,
                    'status' => MemberStatus::Active,
                    'invited_by' => $invitation->invited_by,
                    'invited_at' => $invitation->created_at,
                    'joined_at' => now(),
                    'last_seen_at' => now(),
                ],
            );

            $invitation->forceFill([
                'accepted_at' => now(),
                'accepted_by' => $user->id,
            ])->save();

            return $membership;
        });

        if ($createdUser) {
            Auth::guard('web')->login($user);

            $user->forceFill([
                'last_login_at' => now(),
                'last_login_ip' => $request->ip(),
            ])->save();
        }

        if ($request->hasSession()) {
            $request->session()->regenerate();
        }

        $this->events->record(AuthEvent::INVITATION_ACCEPTED, $request, $user);

        $this->activity->record(
            $request,
            $invitation->workspace,
            'member.joined',
            "{$user->name} joined the workspace as {$invitation->role->key}.",
            $membership,
            ['user_id' => $user->id, 'role' => $invitation->role->key],
        );

        return $this->payload->make($user->refresh(), $request)
            ->response()
            ->setStatusCode(200);
    }

    private function findInvitation(string $token): ?WorkspaceInvitation
    {
        if ($token === '' || strlen($token) > 128) {
            return null;
        }

        return WorkspaceInvitation::query()
            ->with(['workspace', 'role'])
            ->where('token_hash', WorkspaceInvitation::hashToken($token))
            ->first();
    }
}
