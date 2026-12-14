<?php

namespace App\Models;

use App\Enums\MemberStatus;
use App\Enums\UserStatus;
use App\Notifications\ResetPasswordNotification;
use Database\Factories\UserFactory;
use Illuminate\Database\Eloquent\Attributes\Fillable;
use Illuminate\Database\Eloquent\Attributes\Hidden;
use Illuminate\Database\Eloquent\Concerns\HasUlids;
use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Relations\BelongsToMany;
use Illuminate\Database\Eloquent\Relations\HasMany;
use Illuminate\Foundation\Auth\User as Authenticatable;
use Illuminate\Notifications\Notifiable;
use Laravel\Sanctum\HasApiTokens;

#[Fillable(['name', 'email', 'password', 'status', 'password_changed_at', 'last_login_at', 'last_login_ip', 'locked_until'])]
#[Hidden(['password', 'remember_token'])]
class User extends Authenticatable
{
    /** @use HasFactory<UserFactory> */
    use HasApiTokens, HasFactory, HasUlids, Notifiable;

    /**
     * Mirror the database default so unsaved/new models report an active
     * status before a refresh.
     *
     * @var array<string, mixed>
     */
    protected $attributes = [
        'status' => 'active',
    ];

    /**
     * Cached effective permissions, keyed by workspace id.
     *
     * @var array<string, list<string>>
     */
    private array $permissionCache = [];

    /**
     * Get the attributes that should be cast.
     *
     * @return array<string, string>
     */
    protected function casts(): array
    {
        return [
            'email_verified_at' => 'datetime',
            'password' => 'hashed',
            'status' => UserStatus::class,
            'password_changed_at' => 'datetime',
            'last_login_at' => 'datetime',
            'locked_until' => 'datetime',
        ];
    }

    public function memberships(): HasMany
    {
        return $this->hasMany(WorkspaceMember::class);
    }

    public function workspaces(): BelongsToMany
    {
        return $this->belongsToMany(Workspace::class, 'workspace_members')
            ->withPivot(['role_id', 'status', 'joined_at', 'last_seen_at'])
            ->withTimestamps();
    }

    public function authEvents(): HasMany
    {
        return $this->hasMany(AuthEvent::class);
    }

    public function passwordHistories(): HasMany
    {
        return $this->hasMany(PasswordHistory::class);
    }

    public function isActive(): bool
    {
        return $this->status === UserStatus::Active;
    }

    public function isLocked(): bool
    {
        return $this->locked_until !== null && $this->locked_until->isFuture();
    }

    public function membershipFor(Workspace $workspace): ?WorkspaceMember
    {
        return $this->memberships()
            ->with('role')
            ->where('workspace_id', $workspace->id)
            ->where('status', MemberStatus::Active)
            ->first();
    }

    /**
     * Resolve the workspace the session is currently working in.
     *
     * The preferred workspace is only honoured when the user still holds an
     * active membership; otherwise the first active membership is used.
     */
    public function activeWorkspace(?string $preferredWorkspaceId = null): ?Workspace
    {
        $memberships = $this->memberships()
            ->with('workspace')
            ->where('status', MemberStatus::Active)
            ->whereHas('workspace')
            ->get();

        $membership = $preferredWorkspaceId === null
            ? null
            : $memberships->firstWhere('workspace_id', $preferredWorkspaceId);

        return ($membership ?? $memberships->first())?->workspace;
    }

    /**
     * Effective permission keys for a workspace (role permissions only).
     *
     * @return list<string>
     */
    public function permissionsFor(Workspace $workspace): array
    {
        if (array_key_exists($workspace->id, $this->permissionCache)) {
            return $this->permissionCache[$workspace->id];
        }

        $membership = $this->memberships()
            ->with('role.permissions')
            ->where('workspace_id', $workspace->id)
            ->where('status', MemberStatus::Active)
            ->first();

        /** @var list<string> $permissions */
        $permissions = $membership?->role
            ?->permissions
            ->pluck('key')
            ->sort()
            ->values()
            ->all() ?? [];

        return $this->permissionCache[$workspace->id] = $permissions;
    }

    public function hasPermission(string $permission, ?Workspace $workspace = null): bool
    {
        $workspace ??= $this->activeWorkspace();

        return $workspace !== null && in_array($permission, $this->permissionsFor($workspace), true);
    }

    /**
     * Send the SPA password reset link instead of the default web route.
     */
    public function sendPasswordResetNotification(#[\SensitiveParameter] $token)
    {
        $this->notify(new ResetPasswordNotification($token));
    }
}
