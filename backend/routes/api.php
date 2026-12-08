<?php

use App\Http\Controllers\Api\V1\NmapScanController;
use App\Http\Controllers\Api\V1\ScanController;
use Illuminate\Support\Facades\Route;

Route::prefix('v1')->group(function (): void {
    Route::get('/health', [ScanController::class, 'health']);

    Route::post('/scans', [ScanController::class, 'store'])->middleware('throttle:20,1');

    Route::get('/scans/{id}', [ScanController::class, 'show'])
        ->where('id', '[0-9A-HJKMNP-TV-Z]{26}')
        ->name('scans.show');

    Route::get('/scans/{id}/report', [ScanController::class, 'report'])
        ->where('id', '[0-9A-HJKMNP-TV-Z]{26}')
        ->name('scans.report');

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
