<?php

namespace App\Services\Auth;

use App\Models\PasswordHistory;
use App\Models\User;
use Illuminate\Support\Facades\Hash;

class PasswordHistoryService
{
    /**
     * Persist the hash that just became the user's password.
     */
    public function record(User $user): void
    {
        PasswordHistory::query()->create([
            'user_id' => $user->id,
            'password_hash' => $user->getAuthPassword(),
        ]);
    }

    /**
     * Determine whether a plaintext password matches one of the last N hashes.
     */
    public function wasUsedRecently(User $user, string $plainPassword): bool
    {
        $limit = (int) config('auth.password_history', 5);

        if ($limit <= 0) {
            return false;
        }

        return $user->passwordHistories()
            ->latest('created_at')
            ->limit($limit)
            ->get()
            ->contains(fn (PasswordHistory $history): bool => Hash::check($plainPassword, $history->password_hash));
    }
}
