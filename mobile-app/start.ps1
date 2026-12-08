param([string]$ApiUrl, [switch]$CheckOnly)
$ErrorActionPreference = "Stop"
Set-Location -LiteralPath $PSScriptRoot

$node22Dir = Join-Path $env:LOCALAPPDATA "nvm\v22.14.0"
if (Test-Path (Join-Path $node22Dir "node.exe")) {
    $env:PATH = "$node22Dir;$env:PATH"
}

Write-Host "===================================================" -ForegroundColor Cyan
Write-Host "    Starting SmartRental Mobile App (Expo Go)      " -ForegroundColor Green
Write-Host "    Node version: $(node -v)" -ForegroundColor Yellow
Write-Host "===================================================" -ForegroundColor Cyan

# Select an adapter with a gateway; WSL/Hyper-V adapters usually have none.
$lan = Get-NetIPConfiguration | Where-Object { $_.IPv4DefaultGateway -and $_.NetAdapter.Status -eq 'Up' } | Select-Object -First 1
$lanAddress = $lan.IPv4Address.IPAddress | Where-Object { $_ -notmatch '^(127\.|169\.254\.)' } | Select-Object -First 1
if (-not $ApiUrl) { $ApiUrl = $env:EXPO_PUBLIC_API_URL }
if (-not $ApiUrl -and (Test-Path -LiteralPath '.env')) {
    $configuredLine = Get-Content -LiteralPath '.env' | Where-Object { $_ -match '^EXPO_PUBLIC_API_URL=' } | Select-Object -First 1
    if ($configuredLine) { $ApiUrl = $configuredLine.Substring('EXPO_PUBLIC_API_URL='.Length).Trim().Trim('"').Trim("'") }
}
if (-not $ApiUrl -and $lanAddress) { $ApiUrl = "http://${lanAddress}:8080/api/v1" }
if (-not $ApiUrl) { throw 'Cannot find a LAN IPv4 address. Connect Wi-Fi or provide -ApiUrl https://.../api/v1.' }
$env:EXPO_PUBLIC_API_URL = $ApiUrl.TrimEnd('/')
if ($lanAddress) { $env:REACT_NATIVE_PACKAGER_HOSTNAME = $lanAddress }
Write-Host "Backend: $env:EXPO_PUBLIC_API_URL" -ForegroundColor Cyan
try {
    $null = Invoke-RestMethod "$env:EXPO_PUBLIC_API_URL/rooms?page=0&size=1" -TimeoutSec 10
    Write-Host 'Backend is reachable.' -ForegroundColor Green
} catch { Write-Warning 'Backend is unavailable. Start backend/start-local.ps1 and check port 8080.' }
if ($CheckOnly) { return }
npx expo start --lan --clear
