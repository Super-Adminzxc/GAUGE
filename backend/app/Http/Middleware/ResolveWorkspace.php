<?php

namespace App\Http\Middleware;

use App\Models\User;
use App\Models\Workspace;
use Closure;
use Illuminate\Http\Request;
use Symfony\Component\HttpFoundation\Response;

class ResolveWorkspace
{
    /**
     * Resolve the workspace for the request and guarantee an active membership.
     *
     * Routes with a {workspace} parameter are checked against that workspace.
     * All other routes use the workspace stored in the session, falling back to
     * the user's first active membership.
     */
    public function handle(Request $request, Closure $next): Response
    {
        $user = $request->user();

        if (! $user instanceof User) {
            return response()->json(['message' => 'Unauthenticated.'], 401);
        }

        $routeWorkspace = $this->routeWorkspace($request);

        if ($routeWorkspace === false) {
            return response()->json(['message' => 'Workspace not found.'], 404);
        }

        $workspace = $routeWorkspace ?? $this->sessionWorkspace($user, $request);

        if ($workspace === null) {
            return response()->json([
                'message' => 'You do not have access to an active workspace.',
            ], 403);
        }

        $membership = $user->membershipFor($workspace);

        if ($membership === null) {
            return response()->json([
                'message' => 'You do not have access to this workspace.',
            ], 403);
        }

        $request->attributes->set('workspace', $workspace);
        $request->attributes->set('workspace_membership', $membership);

        return $next($request);
    }

    /**
     * Return the bound route workspace, false when the id is invalid, or null
     * when the route is not workspace-scoped.
     */
    private function routeWorkspace(Request $request): Workspace|false|null
    {
        $route = $request->route();

        if ($route === null || ! $route->hasParameter('workspace')) {
            return null;
        }

        $parameter = $route->parameter('workspace');

        if ($parameter instanceof Workspace) {
            return $parameter;
        }

        if (! is_string($parameter) || $parameter === '') {
            return false;
        }

        return Workspace::query()->find($parameter) ?? false;
    }

    private function sessionWorkspace(User $user, Request $request): ?Workspace
    {
        $preferred = $request->hasSession()
            ? $request->session()->get('active_workspace_id')
            : null;

        return $user->activeWorkspace(is_string($preferred) ? $preferred : null);
    }
}
