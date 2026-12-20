<?php

return [

    /*
    |--------------------------------------------------------------------------
    | OWASP ZAP
    |--------------------------------------------------------------------------
    |
    | Gauge starts a private ZAP daemon for each scan, so scans do not collide
    | with a ZAP instance the user may already have open. Set ZAP_PATH to the
    | bundled `zap.bat` / `zap.sh`, a ZAP home directory, or a command on PATH.
    |
    */

    'zap' => [
        'path' => env('ZAP_PATH'),

        'java_path' => env('JAVA_PATH'),

        'port' => (int) env('ZAP_PORT', 8091),

        'api_key' => env('ZAP_API_KEY', 'gauge-zap'),

        'startup_timeout' => (int) env('ZAP_STARTUP_TIMEOUT', 90),

        'scan_timeout' => (int) env('ZAP_SCAN_TIMEOUT', 900),

        'active_scan_timeout' => (int) env('ZAP_ACTIVE_SCAN_TIMEOUT', 1800),

        'allow_private_targets' => (bool) env('ZAP_ALLOW_PRIVATE', false),

        'allow_active_scan' => (bool) env('ZAP_ALLOW_ACTIVE', false),

        'keep_home' => (bool) env('ZAP_KEEP_HOME', false),

        'max_log_lines' => 300,
    ],

    /*
    |--------------------------------------------------------------------------
    | Nmap
    |--------------------------------------------------------------------------
    |
    | Nmap live scanning performs host/port discovery only. Set NMAP_PATH to
    | the nmap executable, or leave it empty to use nmap/nmap.exe on PATH.
    | Private/loopback targets share the ZAP_ALLOW_PRIVATE policy above.
    |
    */

    'nmap' => [
        'path' => env('NMAP_PATH'),

        'timeout' => (int) env('NMAP_TIMEOUT', 300),

        'max_log_lines' => (int) env('NMAP_MAX_LOG_LINES', 300),
    ],

    /*
    |--------------------------------------------------------------------------
    | Nuclei
    |--------------------------------------------------------------------------
    |
    | Nuclei live scanning runs a fixed, non-DAST template tag profile against
    | a single authorized HTTP(S) URL. Set NUCLEI_PATH to the nuclei executable,
    | or leave it empty to use nuclei/nuclei.exe on PATH.
    |
    */

    'nuclei' => [
        'path' => env('NUCLEI_PATH'),

        'timeout' => (int) env('NUCLEI_TIMEOUT', 600),

        'max_log_lines' => (int) env('NUCLEI_MAX_LOG_LINES', 300),

        'max_report_bytes' => 10 * 1024 * 1024,

        'max_results' => 5000,

        'templates' => env('NUCLEI_TEMPLATES'),

        'tags' => 'cve,exposure,misconfig,tech',

        'allow_private_targets' => (bool) env('NUCLEI_ALLOW_PRIVATE', false),
    ],

    /*
    |--------------------------------------------------------------------------
    | SSLyze
    |--------------------------------------------------------------------------
    |
    | SSLyze live scanning runs a fixed TLS configuration profile against a
    | single authorized host:port target. Set SSLYZE_PATH to the sslyze
    | executable, or leave it empty to use sslyze/sslyze.exe on PATH.
    |
    */

    'sslyze' => [
        'path' => env('SSLYZE_PATH'),

        'timeout' => (int) env('SSLYZE_TIMEOUT', 300),

        'max_log_lines' => (int) env('SSLYZE_MAX_LOG_LINES', 300),

        'max_report_bytes' => 10 * 1024 * 1024,

        'allow_private_targets' => (bool) env('SSLYZE_ALLOW_PRIVATE', false),
    ],

    /*
    |--------------------------------------------------------------------------
    | Scan job dispatch
    |--------------------------------------------------------------------------
    |
    | `background` starts an Artisan worker per scan and returns immediately.
    | Use `sync` in tests or when a queue worker is responsible for the job.
    |
    */

    'dispatch' => env('SCAN_DISPATCH', 'background'),

    'scans' => [
        'disk' => env('SCAN_DISK', 'scans'),
    ],

];
