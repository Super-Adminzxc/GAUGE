<?php

namespace App\Http\Middleware;

use App\Models\User;
use App\Models\Workspace;
use Closure;
use Illuminate\Http\Request;
use Symfony\Component\HttpFoundation\Response;

class RequirePermission
{
    /**
     * Require every supplied permission in the resolved workspace.
     */
    public function handle(Request $request, Closure $next, string ...$permissions): Response
    {
        $user = $request->user();
        $workspace = $request->attributes->get('workspace');

        if (! $user instanceof User) {
            return response()->json(['message' => 'Unauthenticated.'], 401);
        }

        if (! $workspace instanceof Workspace) {
            return response()->json([
                'message' => 'No workspace has been resolved for this request.',
            ], 403);
        }

        foreach ($permissions as $permission) {
            if (! $user->hasPermission($permission, $workspace)) {
                return response()->json([
                    'message' => 'You do not have permission to perform this action.',
                    'permission' => $permission,
                ], 403);
            }
        }

        return $next($request);
    }
}
