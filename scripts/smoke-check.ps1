# GAUGE — local Docker smoke check (runs without Docker).
#
# Verifies the pieces that can be checked on a machine with no Docker daemon:
# required files, YAML validity, PHP syntax, and CRLF line endings. If Docker is
# present it additionally runs `docker compose config`.
#
# Usage:  pwsh -File scripts/smoke-check.ps1
#         scripts\smoke-check.ps1 -NoPhp     # skip the PHP lint pass

param(
    [switch]$NoPhp
)

$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
$failed = $false

function Check($label, [scriptblock]$Body) {
    Write-Host "== $label =="
    & $Body
}

Check "Required files" {
    $required = @(
        'docker-compose.yml',
        '.env.example',
        'backend/Dockerfile',
        'backend/.dockerignore',
        'backend/docker-entrypoint.sh',
        'backend/php-fpm.d/zz-gauge.conf',
        'frontend/Dockerfile',
        'frontend/.dockerignore',
        'frontend/nginx.conf'
    )
    foreach ($f in $required) {
        $p = Join-Path $root $f
        if (Test-Path $p) { Write-Host "  OK   $f" }
        else { Write-Host "  MISS $f"; $script:failed = $true }
    }
}

Check "docker-compose.yml (YAML)" {
    $py = Get-Command python -ErrorAction SilentlyContinue
    if (-not $py) { Write-Host "  SKIP python not found"; return }
    $compose = (Join-Path $root 'docker-compose.yml').Replace('\', '/')
    & python -c "import yaml; yaml.safe_load(open(r'$compose', encoding='utf-8')); print('  OK   valid YAML')"
    if ($LASTEXITCODE -ne 0) { $script:failed = $true }
}

Check "Line endings (CRLF check)" {
    foreach ($f in @('backend/docker-entrypoint.sh', 'backend/php-fpm.d/zz-gauge.conf', 'frontend/nginx.conf')) {
        $bytes = [IO.File]::ReadAllBytes((Join-Path $root $f))
        $hasCrlf = $false
        for ($i = 0; $i -lt $bytes.Length - 1; $i++) {
            if ($bytes[$i] -eq 13 -and $bytes[$i + 1] -eq 10) { $hasCrlf = $true; break }
        }
        if ($hasCrlf) { Write-Host "  WARN $f has CRLF endings (should be LF for Linux)"; $script:failed = $true }
        else { Write-Host "  OK   $f (LF)" }
    }
}

if (-not $NoPhp) {
    Check "PHP syntax (backend app/config/routes/database)" {
        $php = Get-Command php -ErrorAction SilentlyContinue
        if (-not $php) { Write-Host "  SKIP php not found"; return }
        $files = Get-ChildItem -Path (Join-Path $root 'backend') -Recurse -Include '*.php' -File |
            Where-Object { $_.FullName -notmatch '\\vendor\\|\\storage\\|\\bootstrap\\cache\\' }
        $bad = 0
        foreach ($file in $files) {
            $out = & php -l $file.FullName 2>&1
            if ($LASTEXITCODE -ne 0) {
                $bad++
                Write-Host "  FAIL $($file.FullName)"
                Write-Host "       $out"
            }
        }
        if ($bad -gt 0) { $script:failed = $true }
        else { Write-Host "  OK   $($files.Count) files linted" }
    }
}

Check "docker compose config" {
    $docker = Get-Command docker -ErrorAction SilentlyContinue
    if (-not $docker) {
        Write-Host "  SKIP docker not found (run on a Docker host / CI to fully validate)"
        return
    }
    & docker compose -f (Join-Path $root 'docker-compose.yml') config --quiet
    if ($LASTEXITCODE -ne 0) { $script:failed = $true } else { Write-Host "  OK" }
}

if ($failed) {
    Write-Host "`nSMOKE CHECK FAILED" -ForegroundColor Red
    exit 1
}
Write-Host "`nSMOKE CHECK PASSED" -ForegroundColor Green
