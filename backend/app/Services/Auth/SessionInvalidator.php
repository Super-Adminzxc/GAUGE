<?php

namespace App\Services\Auth;

use App\Models\User;
use Illuminate\Support\Facades\DB;

class SessionInvalidator
{
    /**
     * Drop every other session for the user (password change/reset).
     *
     * Only the database session driver can enumerate sessions by user id;
     * other drivers expire on their own.
     */
    public function invalidateOthers(User $user, ?string $currentSessionId = null): void
    {
        if (config('session.driver') !== 'database') {
            return;
        }

        DB::connection(config('session.connection'))
            ->table(config('session.table', 'sessions'))
            ->where('user_id', $user->id)
            ->when(
                $currentSessionId !== null,
                fn ($query) => $query->where('id', '!=', $currentSessionId),
            )
            ->delete();
    }

    public function invalidateAll(User $user): void
    {
        $this->invalidateOthers($user);
    }
}
