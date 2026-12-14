<?php

namespace App\Policies;

use App\Models\User;
use App\Models\Workspace;

class WorkspacePolicy
{
    public function view(User $user, Workspace $workspace): bool
    {
        return $user->hasPermission('workspace.view', $workspace);
    }

    public function update(User $user, Workspace $workspace): bool
    {
        return $user->hasPermission('workspace.update', $workspace);
    }

    public function delete(User $user, Workspace $workspace): bool
    {
        return $user->hasPermission('workspace.delete', $workspace);
    }

    public function inviteMember(User $user, Workspace $workspace): bool
    {
        return $user->hasPermission('members.invite', $workspace);
    }
}
