<?php

use App\Http\Controllers\Api\V1\AiAnalysisController;
use App\Http\Controllers\Api\V1\Auth\AuthController;
use App\Http\Controllers\Api\V1\Auth\InvitationController;
use App\Http\Controllers\Api\V1\Auth\PasswordResetController;
use App\Http\Controllers\Api\V1\NmapScanController;
use App\Http\Controllers\Api\V1\NucleiScanController;
use App\Http\Controllers\Api\V1\ScanController;
use App\Http\Controllers\Api\V1\SslyzeScanController;
use App\Http\Controllers\Api\V1\WorkspaceDataController;
use App\Http\Controllers\Api\V1\WorkspaceInvitationController;
use App\Http\Controllers\Api\V1\WorkspaceMemberController;
use Illuminate\Support\Facades\Route;

Route::prefix('v1')->group(function (): void {
    Route::prefix('auth')->group(function (): void {
        Route::post('/login', [AuthController::class, 'login'])
            ->middleware('throttle:login')
            ->name('auth.login');

        Route::post('/forgot-password', [PasswordResetController::class, 'forgot'])
            ->middleware('throttle:password-reset')
            ->name('auth.password.email');

        Route::post('/reset-password', [PasswordResetController::class, 'reset'])
            ->middleware('throttle:password-reset')
            ->name('auth.password.store');

        Route::get('/invitations/{token}', [InvitationController::class, 'show'])
            ->name('auth.invitations.show');

        Route::post('/invitations/{token}', [InvitationController::class, 'accept'])
            ->middleware('throttle:invitations')
            ->name('auth.invitations.accept');

        Route::middleware(['auth:sanctum', 'active'])->group(function (): void {
            Route::get('/me', [AuthController::class, 'me'])->name('auth.me');
            Route::post('/logout', [AuthController::class, 'logout'])->name('auth.logout');
            Route::patch('/profile', [AuthController::class, 'updateProfile'])->name('auth.profile.update');
            Route::put('/password', [AuthController::class, 'changePassword'])->name('auth.password.update');
            Route::patch('/workspace', [AuthController::class, 'switchWorkspace'])->name('auth.workspace.switch');
        });
    });

    Route::middleware(['auth:sanctum', 'active', 'workspace.resolve'])->group(function (): void {
        Route::get('/workspace-data', [WorkspaceDataController::class, 'show'])
            ->middleware('permission:workspace.view')
            ->name('workspace-data.show');

        Route::put('/workspace-data', [WorkspaceDataController::class, 'update'])
            ->middleware('permission:workspace.view')
            ->name('workspace-data.update');

        Route::post('/ai/analyze', [AiAnalysisController::class, 'analyze'])
            ->middleware(['permission:ai.run', 'throttle:30,1'])
            ->name('ai.analyze');

        Route::get('/health', [ScanController::class, 'health'])
            ->middleware('permission:scans.view');

        Route::post('/scans', [ScanController::class, 'store'])
            ->middleware(['permission:scans.run', 'throttle:20,1']);

        Route::get('/scans/{id}', [ScanController::class, 'show'])
            ->where('id', '[0-9A-HJKMNP-TV-Z]{26}')
            ->middleware('permission:scans.view')
            ->name('scans.show');

        Route::get('/scans/{id}/report', [ScanController::class, 'report'])
            ->where('id', '[0-9A-HJKMNP-TV-Z]{26}')
            ->middleware('permission:reports.view')
            ->name('scans.report');

        Route::get('/workspaces/{workspace}/members', [WorkspaceMemberController::class, 'index'])
            ->middleware('permission:members.view')
            ->name('workspace.members.index');

        Route::patch('/workspaces/{workspace}/members/{member}', [WorkspaceMemberController::class, 'update'])
            ->middleware('permission:members.update_role')
            ->name('workspace.members.update');

        Route::delete('/workspaces/{workspace}/members/{member}', [WorkspaceMemberController::class, 'destroy'])
            ->middleware('permission:members.remove')
            ->name('workspace.members.destroy');

        Route::post('/workspaces/{workspace}/invitations', [WorkspaceInvitationController::class, 'store'])
            ->middleware('permission:members.invite')
            ->name('workspace.invitations.store');

        Route::prefix('nmap')->group(function (): void {
            Route::get('/health', [NmapScanController::class, 'health'])
                ->middleware('permission:scans.view');

            Route::post('/scans', [NmapScanController::class, 'store'])
                ->middleware(['permission:scans.run', 'throttle:20,1']);

            Route::get('/scans/{id}', [NmapScanController::class, 'show'])
                ->where('id', '[0-9A-HJKMNP-TV-Z]{26}')
                ->middleware('permission:scans.view')
                ->name('nmap.scans.show');

            Route::get('/scans/{id}/report', [NmapScanController::class, 'report'])
                ->where('id', '[0-9A-HJKMNP-TV-Z]{26}')
                ->middleware('permission:reports.view')
                ->name('nmap.scans.report');
        });

        Route::prefix('nuclei')->group(function (): void {
            Route::get('/health', [NucleiScanController::class, 'health'])
                ->middleware('permission:scans.view');

            Route::post('/scans', [NucleiScanController::class, 'store'])
                ->middleware(['permission:scans.run', 'throttle:20,1']);

            Route::get('/scans/{id}', [NucleiScanController::class, 'show'])
                ->where('id', '[0-9A-HJKMNP-TV-Z]{26}')
                ->middleware('permission:scans.view')
                ->name('nuclei.scans.show');

            Route::get('/scans/{id}/report', [NucleiScanController::class, 'report'])
                ->where('id', '[0-9A-HJKMNP-TV-Z]{26}')
                ->middleware('permission:reports.view')
                ->name('nuclei.scans.report');
        });

        Route::prefix('sslyze')->group(function (): void {
            Route::get('/health', [SslyzeScanController::class, 'health'])
                ->middleware('permission:scans.view');

            Route::post('/scans', [SslyzeScanController::class, 'store'])
                ->middleware(['permission:scans.run', 'throttle:20,1']);

            Route::get('/scans/{id}', [SslyzeScanController::class, 'show'])
                ->where('id', '[0-9A-HJKMNP-TV-Z]{26}')
                ->middleware('permission:scans.view')
                ->name('sslyze.scans.show');

            Route::get('/scans/{id}/report', [SslyzeScanController::class, 'report'])
                ->where('id', '[0-9A-HJKMNP-TV-Z]{26}')
                ->middleware('permission:reports.view')
                ->name('sslyze.scans.report');
        });
    });
});
