param([switch]$InstallDependencies, [int]$Port = 8000)
$ErrorActionPreference = 'Stop'
Set-Location $PSScriptRoot
$env:PYTHONUTF8 = '1'
$pythonPath = Join-Path $PSScriptRoot '.venv\Scripts\python.exe'
if (-not (Test-Path -LiteralPath $pythonPath)) {
    & py -3.12 -m venv .venv
    if ($LASTEXITCODE -ne 0) { throw 'Can cai Python 3.12: py install 3.12' }
    $InstallDependencies = $true
}
if ($InstallDependencies) {
    & $pythonPath -m pip install -r requirements-lock.txt
    if ($LASTEXITCODE -ne 0) { throw 'Khong cai duoc thu vien AI.' }
}
# Read only the AI key from the backend configuration; never print its value.
$backendEnv = Join-Path $PSScriptRoot '..\backend\.env'
if (-not $env:INTERNAL_API_KEY -and (Test-Path -LiteralPath $backendEnv)) {
    foreach ($line in Get-Content -LiteralPath $backendEnv) {
        if ($line -match '^\s*AI_SERVICE_API_KEY\s*=\s*(.*?)\s*$') {
            $env:INTERNAL_API_KEY = $matches[1].Trim('"', "'")
        }
    }
}
Write-Host "SmartRental AI: http://127.0.0.1:$Port/docs"
& $pythonPath -X utf8 -m uvicorn app.main:app --host 127.0.0.1 --port $Port
exit $LASTEXITCODE
