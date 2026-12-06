param([switch]$SkipBuild)
$ErrorActionPreference = 'Stop'
Set-Location $PSScriptRoot

# Load environment variables from .env
if (Test-Path (Join-Path $PSScriptRoot '.env')) {
    Get-Content -LiteralPath (Join-Path $PSScriptRoot '.env') | ForEach-Object {
        if ($_ -match '^\s*([A-Za-z0-9_]+)\s*=\s*(.*)\s*$') {
            [Environment]::SetEnvironmentVariable($matches[1], $matches[2].Trim(), 'Process')
        }
    }
}

# Compile first; Windows locks a running JAR, so package after stopping our instance.
$mavenPath = Join-Path $PSScriptRoot '.maven\apache-maven-3.9.6\bin\mvn.cmd'
if (-not $SkipBuild) {
    & $mavenPath compile -DskipTests -q
    if ($LASTEXITCODE -ne 0) { throw 'Bien dich backend that bai; khong khoi dong JAR cu.' }
}
$jarPath = Join-Path $PSScriptRoot 'target\smart-rental-backend-0.0.1-SNAPSHOT.jar'
if ($SkipBuild -and -not (Test-Path -LiteralPath $jarPath)) { throw 'Chua co JAR. Chay lai khong kem -SkipBuild.' }

# Only replace this project's backend; never stop an unrelated service.
$listeners = @(Get-NetTCPConnection -LocalPort 8080 -State Listen -ErrorAction SilentlyContinue)
if ($listeners.Count -gt 0) {
    $backendProcess = Get-CimInstance Win32_Process -Filter "ProcessId = $($listeners[0].OwningProcess)"
    if ($backendProcess.CommandLine -notmatch 'smart-rental-backend|PhongTroBackendApplication') {
        throw 'Cong 8080 dang duoc ung dung khac su dung. Hay kiem tra truoc khi khoi dong.'
    }
    Stop-Process -Id $listeners[0].OwningProcess -Force
    Start-Sleep -Seconds 1
}

if (-not $SkipBuild) {
    & $mavenPath package -DskipTests -q
    if ($LASTEXITCODE -ne 0) { throw 'Dong goi backend that bai; khong khoi dong JAR cu.' }
}

Write-Host "Khoi dong PhongTroBackendApplication..." -ForegroundColor Green
& java -jar $jarPath
exit $LASTEXITCODE
