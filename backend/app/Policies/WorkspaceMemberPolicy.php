<?php

namespace App\Policies;

use App\Models\User;
use App\Models\Workspace;
use App\Models\WorkspaceMember;

class WorkspaceMemberPolicy
{
    public function viewAny(User $user, Workspace $workspace): bool
    {
        return $user->hasPermission('members.view', $workspace);
    }

    public function updateRole(User $user, WorkspaceMember $member): bool
    {
        return $user->hasPermission('members.update_role', $member->workspace);
    }

    public function remove(User $user, WorkspaceMember $member): bool
    {
        return $user->hasPermission('members.remove', $member->workspace);
    }
}
