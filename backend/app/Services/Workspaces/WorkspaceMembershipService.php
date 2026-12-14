<?php

namespace App\Services\Workspaces;

use App\Enums\MemberStatus;
use App\Models\Role;
use App\Models\WorkspaceMember;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\ValidationException;

class WorkspaceMembershipService
{
    /**
     * Change a member's role without removing the workspace's last admin.
     */
    public function updateRole(WorkspaceMember $member, Role $role): WorkspaceMember
    {
        return DB::transaction(function () use ($member, $role): WorkspaceMember {
            $locked = $this->lockMember($member);

            if ($locked->role_id === $role->id) {
                return $locked;
            }

            if (
                $this->isActiveAdmin($locked)
                && ! $this->roleGrantsAdmin($role)
                && ! $this->hasOtherActiveAdmin($locked)
            ) {
                throw ValidationException::withMessages([
                    'role' => ['A workspace must keep at least one active Admin.'],
                ]);
            }

            $locked->forceFill(['role_id' => $role->id])->save();

            return $locked->refresh()->load(['user', 'role']);
        });
    }

    /**
     * Remove a member from the workspace while preserving the last admin.
     */
    public function remove(WorkspaceMember $member): WorkspaceMember
    {
        return DB::transaction(function () use ($member): WorkspaceMember {
            $locked = $this->lockMember($member);

            if ($this->isActiveAdmin($locked) && ! $this->hasOtherActiveAdmin($locked)) {
                throw ValidationException::withMessages([
                    'member' => ['A workspace must keep at least one active Admin.'],
                ]);
            }

            $locked->forceFill(['status' => MemberStatus::Suspended])->save();

            return $locked->refresh()->load(['user', 'role']);
        });
    }

    private function lockMember(WorkspaceMember $member): WorkspaceMember
    {
        return WorkspaceMember::query()
            ->whereKey($member->getKey())
            ->lockForUpdate()
            ->firstOrFail();
    }

    private function isActiveAdmin(WorkspaceMember $member): bool
    {
        return $member->status === MemberStatus::Active
            && Role::query()
                ->whereKey($member->role_id)
                ->whereHas('permissions', fn ($query) => $query->where('key', 'members.update_role'))
                ->exists();
    }

    private function roleGrantsAdmin(Role $role): bool
    {
        return $role->permissions()->where('key', 'members.update_role')->exists();
    }

    private function hasOtherActiveAdmin(WorkspaceMember $member): bool
    {
        return WorkspaceMember::query()
            ->where('workspace_id', $member->workspace_id)
            ->whereKeyNot($member->getKey())
            ->where('status', MemberStatus::Active)
            ->whereHas('role.permissions', fn ($query) => $query->where('key', 'members.update_role'))
            ->exists();
    }
}
