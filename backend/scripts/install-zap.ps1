param(
    [string]$Version = '2.17.1',
    [switch]$Force
)

$ErrorActionPreference = 'Stop'

$backend = Split-Path -Parent $PSScriptRoot
$tools = Join-Path $backend 'tools'
$zip = Join-Path $tools ("ZAP_{0}_Core.zip" -f $Version)
$zapRoot = Join-Path $tools 'zap'
$expected = Join-Path $zapRoot ("ZAP_{0}" -f $Version)
$executable = Join-Path $expected 'zap.bat'

if (-not $Force -and (Test-Path $executable)) {
    Write-Host "OWASP ZAP $Version is already installed: $executable"
    exit 0
}

$java = Get-Command java -ErrorAction SilentlyContinue
if (-not $java) {
    Write-Warning 'Java 17 or newer is required by OWASP ZAP and was not found on PATH.'
}

New-Item -ItemType Directory -Force -Path $tools | Out-Null

if ($Force -or -not (Test-Path $zip)) {
    $url = "https://github.com/zaproxy/zaproxy/releases/download/v{0}/ZAP_{0}_Core.zip" -f $Version
    Write-Host "Downloading $url"
    Invoke-WebRequest -Uri $url -OutFile $zip -Headers @{ 'User-Agent' = 'gauge-setup' }
}

if (Test-Path $expected) {
    Remove-Item -Recurse -Force $expected
}

New-Item -ItemType Directory -Force -Path $zapRoot | Out-Null
Expand-Archive -Path $zip -DestinationPath $zapRoot -Force

if (-not (Test-Path $executable)) {
    throw "OWASP ZAP installation failed: $executable was not created."
}

Write-Host "OWASP ZAP $Version installed: $executable"
Write-Host 'The backend auto-detects this bundled copy; set ZAP_PATH to override it.'
