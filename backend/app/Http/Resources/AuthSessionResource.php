<?php

namespace App\Http\Resources;

use App\Enums\MemberStatus;
use App\Models\User;
use App\Models\Workspace;
use App\Models\WorkspaceMember;
use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\JsonResource;

/**
 * Safe session payload. Never exposes password hashes, tokens, or secrets.
 *
 * @mixin User
 */
class AuthSessionResource extends JsonResource
{
    public function __construct(
        $resource,
        private readonly ?Workspace $activeWorkspace = null,
    ) {
        parent::__construct($resource);
    }

    /**
     * @return array<string, mixed>
     */
    public function toArray(Request $request): array
    {
        $workspace = $this->activeWorkspace;

        return [
            'user' => UserResource::make($this->resource)->resolve($request),
            'memberships' => $this->memberships()
                ->with(['workspace', 'role'])
                ->where('status', MemberStatus::Active)
                ->get()
                ->map(fn (WorkspaceMember $membership): array => [
                    'workspace' => [
                        'id' => $membership->workspace->id,
                        'name' => $membership->workspace->name,
                        'slug' => $membership->workspace->slug,
                    ],
                    'role' => [
                        'key' => $membership->role->key,
                        'name' => $membership->role->name,
                        'level' => $membership->role->level,
                    ],
                    'joined_at' => $membership->joined_at,
                ])
                ->values()
                ->all(),
            'active_workspace' => $workspace === null ? null : [
                'id' => $workspace->id,
                'name' => $workspace->name,
                'slug' => $workspace->slug,
                'role' => ($membership = $this->resource->membershipFor($workspace)) === null ? null : [
                    'key' => $membership->role->key,
                    'name' => $membership->role->name,
                    'level' => $membership->role->level,
                ],
                'permissions' => $this->resource->permissionsFor($workspace),
            ],
        ];
    }
}
