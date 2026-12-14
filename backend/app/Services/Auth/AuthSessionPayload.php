<?php

namespace App\Services\Auth;

use App\Http\Resources\AuthSessionResource;
use App\Models\User;
use Illuminate\Http\Request;

class AuthSessionPayload
{
    /**
     * Build the safe session payload for the active workspace.
     */
    public function make(User $user, Request $request): AuthSessionResource
    {
        $preferredWorkspaceId = $request->hasSession()
            ? $request->session()->get('active_workspace_id')
            : null;

        return new AuthSessionResource(
            $user,
            $user->activeWorkspace(is_string($preferredWorkspaceId) ? $preferredWorkspaceId : null),
        );
    }
}
