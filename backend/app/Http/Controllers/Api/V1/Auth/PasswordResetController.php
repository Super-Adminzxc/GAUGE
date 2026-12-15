<?php

namespace App\Http\Controllers\Api\V1\Auth;

use App\Http\Controllers\Controller;
use App\Http\Requests\Auth\ForgotPasswordRequest;
use App\Http\Requests\Auth\ResetPasswordRequest;
use App\Models\AuthEvent;
use App\Models\User;
use App\Services\Auth\AuthEventLogger;
use App\Services\Auth\PasswordHistoryService;
use App\Services\Auth\SessionInvalidator;
use Illuminate\Http\JsonResponse;
use Illuminate\Support\Facades\Hash;
use Illuminate\Support\Facades\Password;
use Illuminate\Validation\ValidationException;
use Throwable;

class PasswordResetController extends Controller
{
    public function __construct(
        private readonly AuthEventLogger $events,
        private readonly PasswordHistoryService $history,
        private readonly SessionInvalidator $sessions,
    ) {}

    public function forgot(ForgotPasswordRequest $request): JsonResponse
    {
        $email = (string) $request->validated('email');
        $user = User::query()->where('email', $email)->first();

        if ($user !== null && $user->isActive()) {
            try {
                $token = Password::broker()->createToken($user);
                $user->sendPasswordResetNotification($token);
            } catch (Throwable $exception) {
                // Keep the response generic if mail transport is unavailable.
                report($exception);
            }

            $this->events->record(AuthEvent::PASSWORD_RESET_REQUESTED, $request, $user);
        }

        return response()->json([
            'message' => 'If an account exists for that email, a password reset link has been sent.',
        ]);
    }

    public function reset(ResetPasswordRequest $request): JsonResponse
    {
        $status = Password::broker()->reset(
            $request->only('email', 'token', 'password', 'password_confirmation'),
            function (User $user, string $password) use ($request): void {
                if (! $user->isActive()) {
                    throw ValidationException::withMessages([
                        'email' => ['This account is not active.'],
                    ]);
                }

                if ($this->history->wasUsedRecently($user, $password)) {
                    throw ValidationException::withMessages([
                        'password' => ['You cannot reuse a recent password.'],
                    ]);
                }

                $user->forceFill([
                    'password' => Hash::make($password),
                    'password_changed_at' => now(),
                ])->save();

                $this->history->record($user);
                $this->sessions->invalidateAll($user);

                $this->events->record(AuthEvent::PASSWORD_RESET_COMPLETED, $request, $user);
            },
        );

        if ($status !== Password::PASSWORD_RESET) {
            throw ValidationException::withMessages([
                'email' => [__($status)],
            ]);
        }

        return response()->json([
            'message' => __($status),
        ]);
    }
}
