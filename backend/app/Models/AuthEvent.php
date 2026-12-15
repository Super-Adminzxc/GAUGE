<?php

namespace App\Models;

use Database\Factories\AuthEventFactory;
use Illuminate\Database\Eloquent\Attributes\Fillable;
use Illuminate\Database\Eloquent\Concerns\HasUlids;
use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use LogicException;

#[Fillable(['user_id', 'email', 'event', 'ip_address', 'user_agent'])]
class AuthEvent extends Model
{
    /** @use HasFactory<AuthEventFactory> */
    use HasFactory, HasUlids;

    public const UPDATED_AT = null;

    public const LOGIN_SUCCEEDED = 'login_succeeded';

    public const LOGIN_FAILED = 'login_failed';

    public const LOGGED_OUT = 'logged_out';

    public const PASSWORD_RESET_REQUESTED = 'password_reset_requested';

    public const PASSWORD_RESET_COMPLETED = 'password_reset_completed';

    public const PASSWORD_CHANGED = 'password_changed';

    public const INVITATION_ACCEPTED = 'invitation_accepted';

    /**
     * Get the attributes that should be cast.
     *
     * @return array<string, string>
     */
    protected function casts(): array
    {
        return [
            'created_at' => 'datetime',
        ];
    }

    protected static function booted(): void
    {
        static::updating(function (): void {
            throw new LogicException('Authentication events are append-only.');
        });

        static::deleting(function (): void {
            throw new LogicException('Authentication events are append-only.');
        });
    }

    public function user(): BelongsTo
    {
        return $this->belongsTo(User::class);
    }
}
