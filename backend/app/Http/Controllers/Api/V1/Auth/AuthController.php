<?php

namespace App\Http\Controllers\Api\V1\Auth;

use App\Enums\MemberStatus;
use App\Http\Controllers\Controller;
use App\Http\Requests\Auth\ChangePasswordRequest;
use App\Http\Requests\Auth\LoginRequest;
use App\Http\Requests\Auth\SwitchWorkspaceRequest;
use App\Http\Requests\Auth\UpdateProfileRequest;
use App\Models\AuthEvent;
use App\Models\User;
use App\Services\Auth\AuthEventLogger;
use App\Services\Auth\AuthSessionPayload;
use App\Services\Auth\PasswordHistoryService;
use App\Services\Auth\SessionInvalidator;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Http\Response;
use Illuminate\Support\Facades\Auth;
use Illuminate\Support\Facades\Hash;
use Illuminate\Validation\ValidationException;
use Laravel\Sanctum\TransientToken;

class AuthController extends Controller
{
    public function __construct(
        private readonly AuthEventLogger $events,
        private readonly AuthSessionPayload $payload,
        private readonly PasswordHistoryService $history,
        private readonly SessionInvalidator $sessions,
    ) {}

    public function login(LoginRequest $request): JsonResponse
    {
        $data = $request->validated();
        $email = (string) $data['email'];

        $user = User::query()->where('email', $email)->first();

        if ($user === null || ! Hash::check((string) $data['password'], $user->password)) {
            $this->events->record(AuthEvent::LOGIN_FAILED, $request, $user, $email);

            throw ValidationException::withMessages([
                'email' => [__('auth.failed')],
            ]);
        }

        if ($user->isLocked()) {
            $this->events->record(AuthEvent::LOGIN_FAILED, $request, $user);

            throw ValidationException::withMessages([
                'email' => ['This account is temporarily locked. Try again later.'],
            ]);
        }

        if (! $user->isActive()) {
            $this->events->record(AuthEvent::LOGIN_FAILED, $request, $user);

            throw ValidationException::withMessages([
                'email' => ['This account is not active.'],
            ]);
        }

        if (! $request->hasSession()) {
            throw ValidationException::withMessages([
                'email' => ['Sign-in requires a first-party browser session.'],
            ]);
        }

        if (Hash::needsRehash($user->password)) {
            $user->forceFill(['password' => Hash::make((string) $data['password'])])->save();
        }

        Auth::guard('web')->login($user, (bool) ($data['remember'] ?? false));
        $request->session()->regenerate();

        $user->forceFill([
            'last_login_at' => now(),
            'last_login_ip' => $request->ip(),
            'locked_until' => null,
        ])->save();

        $this->events->record(AuthEvent::LOGIN_SUCCEEDED, $request, $user);

        return $this->payload->make($user, $request)
            ->response()
            ->setStatusCode(200);
    }

    public function me(Request $request): JsonResponse
    {
        /** @var User $user */
        $user = $request->user();

        return $this->payload->make($user, $request)
            ->response()
            ->setStatusCode(200);
    }

    public function logout(Request $request): Response
    {
        /** @var User $user */
        $user = $request->user();

        $token = $user->currentAccessToken();

        if ($token !== null && ! $token instanceof TransientToken) {
            $token->delete();
        }

        $this->events->record(AuthEvent::LOGGED_OUT, $request, $user);

        Auth::guard('web')->logout();

        if ($request->hasSession()) {
            $request->session()->invalidate();
            $request->session()->regenerateToken();
        }

        return response()->noContent();
    }

    public function switchWorkspace(SwitchWorkspaceRequest $request): JsonResponse
    {
        /** @var User $user */
        $user = $request->user();

        $membership = $user->memberships()
            ->where('workspace_id', $request->string('workspace_id')->toString())
            ->where('status', MemberStatus::Active)
            ->first();

        if ($membership === null) {
            throw ValidationException::withMessages([
                'workspace_id' => ['You do not have access to that workspace.'],
            ]);
        }

        if (! $request->hasSession()) {
            throw ValidationException::withMessages([
                'workspace_id' => ['Workspace switching requires a first-party browser session.'],
            ]);
        }

        $request->session()->put('active_workspace_id', $membership->workspace_id);
        $membership->forceFill(['last_seen_at' => now()])->save();

        return $this->payload->make($user->refresh(), $request)
            ->response()
            ->setStatusCode(200);
    }

    public function updateProfile(UpdateProfileRequest $request): JsonResponse
    {
        /** @var User $user */
        $user = $request->user();

        $user->forceFill(['name' => trim((string) $request->validated('name'))])->save();

        return $this->payload->make($user->refresh(), $request)
            ->response()
            ->setStatusCode(200);
    }

    public function changePassword(ChangePasswordRequest $request): JsonResponse
    {        /** @var User $user */
        $user = $request->user();
        $data = $request->validated();

        if (! Hash::check((string) $data['current_password'], $user->password)) {
            throw ValidationException::withMessages([
                'current_password' => ['The current password is incorrect.'],
            ]);
        }

        if ($this->history->wasUsedRecently($user, (string) $data['password'])) {
            throw ValidationException::withMessages([
                'password' => ['You cannot reuse a recent password.'],
            ]);
        }

        $user->forceFill([
            'password' => Hash::make((string) $data['password']),
            'password_changed_at' => now(),
        ])->save();

        $this->history->record($user);
        $this->sessions->invalidateOthers($user, $request->hasSession() ? $request->session()->getId() : null);

        if ($request->hasSession()) {
            $request->session()->regenerate();
        }

        $this->events->record(AuthEvent::PASSWORD_CHANGED, $request, $user);

        return response()->json([
            'message' => 'Password changed. Other sessions have been signed out.',
        ]);
    }
}
