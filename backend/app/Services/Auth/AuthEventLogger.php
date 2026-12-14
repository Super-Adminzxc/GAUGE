<?php

namespace App\Services\Auth;

use App\Models\AuthEvent;
use App\Models\User;
use Illuminate\Http\Request;
use Illuminate\Support\Str;

class AuthEventLogger
{
    /**
     * Append an authentication audit event.
     *
     * Failed attempts may have no matching user, so the email is stored on the
     * event itself instead of relying on the foreign key.
     */
    public function record(
        string $event,
        Request $request,
        ?User $user = null,
        ?string $email = null,
    ): AuthEvent {
        $normalizedEmail = Str::lower(trim((string) ($email ?? $user?->email ?? '')));

        return AuthEvent::query()->create([
            'user_id' => $user?->id,
            'email' => $normalizedEmail === '' ? null : $normalizedEmail,
            'event' => $event,
            'ip_address' => $request->ip(),
            'user_agent' => Str::limit((string) $request->userAgent(), 2000, ''),
        ]);
    }
}
