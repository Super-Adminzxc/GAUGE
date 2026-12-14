<?php

use App\Http\Controllers\Api\V1\Auth\AuthController;
use App\Http\Controllers\Api\V1\Auth\InvitationController;
use App\Http\Controllers\Api\V1\Auth\PasswordResetController;
use App\Http\Controllers\Api\V1\NmapScanController;
use App\Http\Controllers\Api\V1\ScanController;
use App\Http\Controllers\Api\V1\WorkspaceInvitationController;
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

    Route::middleware(['auth:sanctum', 'active'])->group(function (): void {
        Route::get('/health', [ScanController::class, 'health']);

        Route::post('/scans', [ScanController::class, 'store'])->middleware('throttle:20,1');

        Route::get('/scans/{id}', [ScanController::class, 'show'])
            ->where('id', '[0-9A-HJKMNP-TV-Z]{26}')
            ->name('scans.show');

        Route::get('/scans/{id}/report', [ScanController::class, 'report'])
            ->where('id', '[0-9A-HJKMNP-TV-Z]{26}')
            ->name('scans.report');

        Route::post('/workspaces/{workspace}/invitations', [WorkspaceInvitationController::class, 'store'])
            ->name('workspace.invitations.store');

        Route::prefix('nmap')->group(function (): void {
            Route::get('/health', [NmapScanController::class, 'health']);

            Route::post('/scans', [NmapScanController::class, 'store'])->middleware('throttle:20,1');

            Route::get('/scans/{id}', [NmapScanController::class, 'show'])
                ->where('id', '[0-9A-HJKMNP-TV-Z]{26}')
                ->name('nmap.scans.show');

            Route::get('/scans/{id}/report', [NmapScanController::class, 'report'])
                ->where('id', '[0-9A-HJKMNP-TV-Z]{26}')
                ->name('nmap.scans.report');
        });
    });
});
