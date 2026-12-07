$ErrorActionPreference = "Stop"

$node22Dir = Join-Path $env:LOCALAPPDATA "nvm\v22.14.0"
if (Test-Path (Join-Path $node22Dir "node.exe")) {
    $env:PATH = "$node22Dir;$env:PATH"
}

Write-Host "===================================================" -ForegroundColor Cyan
Write-Host "    Starting SmartRental Mobile App (Expo Go)      " -ForegroundColor Green
Write-Host "    Node version: $(node -v)" -ForegroundColor Yellow
Write-Host "===================================================" -ForegroundColor Cyan

npx expo start --lan --clear
