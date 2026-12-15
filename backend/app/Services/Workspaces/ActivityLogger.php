<?php

namespace App\Services\Workspaces;

use App\Models\ActivityLog;
use App\Models\User;
use App\Models\Workspace;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Http\Request;

class ActivityLogger
{
    /**
     * Append an immutable workspace activity entry.
     *
     * @param  array<string, mixed>  $properties
     */
    public function record(
        Request $request,
        Workspace $workspace,
        string $action,
        string $description,
        ?Model $subject = null,
        array $properties = [],
    ): ActivityLog {
        $actor = $request->user();

        return ActivityLog::query()->create([
            'workspace_id' => $workspace->id,
            'actor_id' => $actor instanceof User ? $actor->id : null,
            'action' => $action,
            'subject_type' => $subject?->getMorphClass(),
            'subject_id' => $subject?->getKey(),
            'description' => $description,
            'properties' => $properties === [] ? null : $properties,
            'ip_address' => $request->ip(),
            'user_agent' => $request->userAgent(),
        ]);
    }
}
