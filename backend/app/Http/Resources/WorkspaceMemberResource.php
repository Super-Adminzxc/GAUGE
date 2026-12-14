<?php

namespace App\Http\Resources;

use App\Models\WorkspaceMember;
use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\JsonResource;

/**
 * @mixin WorkspaceMember
 */
class WorkspaceMemberResource extends JsonResource
{
    /**
     * @return array<string, mixed>
     */
    public function toArray(Request $request): array
    {
        return [
            'id' => $this->id,
            'user' => [
                'id' => $this->user->id,
                'name' => $this->user->name,
                'email' => $this->user->email,
            ],
            'role' => [
                'key' => $this->role->key,
                'name' => $this->role->name,
                'level' => $this->role->level,
            ],
            'status' => $this->status->value,
            'joined_at' => $this->joined_at,
            'last_seen_at' => $this->last_seen_at,
        ];
    }
}
