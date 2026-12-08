param([switch]$Offline)
$ErrorActionPreference = 'Stop'
$settings = @{}
$envFile = Join-Path $PSScriptRoot '.env'
if (Test-Path -LiteralPath $envFile) {
    foreach ($line in Get-Content -LiteralPath $envFile) {
        if ($line -match '^\s*([A-Za-z0-9_]+)\s*=\s*(.*?)\s*$') {
            $settings[$matches[1]] = $matches[2].Trim().Trim('"').Trim("'")
        }
    }
}
function Get-Setting([string]$Name, [string]$Fallback = '') {
    $value = [Environment]::GetEnvironmentVariable($Name)
    if (-not [string]::IsNullOrWhiteSpace($value)) { return $value }
    if ($settings.ContainsKey($Name)) { return $settings[$Name] }
    return $Fallback
}

$report = [System.Collections.Generic.List[object]]::new()
$credentials = -not [string]::IsNullOrWhiteSpace((Get-Setting 'VNPT_SMARTCA_SP_ID')) -and -not [string]::IsNullOrWhiteSpace((Get-Setting 'VNPT_SMARTCA_SP_PASSWORD'))
$report.Add([pscustomobject]@{ Check='SP credentials configured'; Passed=$credentials })
$rootPath = Get-Setting 'VNPT_SMARTCA_TRUSTED_CERTIFICATES_PEM'
$trusted = $false
$expectedPins = @((Get-Setting 'VNPT_SMARTCA_TRUSTED_CA_SHA256').Replace(':','').ToUpperInvariant() -split '[,;\s]+' | Where-Object { $_ })
$pinsMatch = $expectedPins.Count -gt 0
$uatOnly = (Get-Setting 'VNPT_SMARTCA_TRUSTED_CA_UAT_ONLY' 'false') -eq 'true'
$environmentMatches = $true
if ($uatOnly) {
    try {
        $gateway = [Uri](Get-Setting 'VNPT_SMARTCA_BASE_URL' 'https://rmgateway.vnptit.vn/sca/sp769')
        $profiles = (Get-Setting 'SPRING_PROFILES_ACTIVE' 'dev') -split ','
        $environmentMatches = $gateway.Host -eq 'rmgateway.vnptit.vn' -and @($profiles | Where-Object { $_.Trim() -in @('dev','test','local') }).Count -gt 0 -and $expectedPins.Count -gt 0
    } catch { $environmentMatches = $false }
}
if (-not [string]::IsNullOrWhiteSpace($rootPath)) {
    if (-not [IO.Path]::IsPathRooted($rootPath)) { $rootPath = Join-Path $PSScriptRoot $rootPath }
    try {
        $roots = [System.Security.Cryptography.X509Certificates.X509Certificate2Collection]::new()
        $roots.ImportFromPemFile($rootPath)
        $trusted = $roots.Count -gt 0
        foreach ($root in $roots) {
            $ca = $root.Extensions | Where-Object { $_ -is [System.Security.Cryptography.X509Certificates.X509BasicConstraintsExtension] } | Select-Object -First 1
            $usage = $root.Extensions | Where-Object { $_ -is [System.Security.Cryptography.X509Certificates.X509KeyUsageExtension] } | Select-Object -First 1
            if ($null -eq $ca -or -not $ca.CertificateAuthority -or $root.NotBefore -gt (Get-Date) -or $root.NotAfter -le (Get-Date)) { $trusted = $false }
            if ($null -ne $usage -and ($usage.KeyUsages -band [System.Security.Cryptography.X509Certificates.X509KeyUsageFlags]::KeyCertSign) -eq 0) { $trusted = $false }
            if ($expectedPins.Count -gt 0 -and $root.GetCertHashString([System.Security.Cryptography.HashAlgorithmName]::SHA256) -notin $expectedPins) { $pinsMatch = $false }
        }
    } catch { $trusted = $false; $pinsMatch = $false }
}
$report.Add([pscustomobject]@{ Check='Trusted CA file is readable, valid and contains CA certificates'; Passed=$trusted })
if ($expectedPins.Count -gt 0 -or $uatOnly) { $report.Add([pscustomobject]@{ Check='CA SHA-256 matches the configured fingerprint pin'; Passed=($trusted -and $pinsMatch) }) }
if ($uatOnly) { $report.Add([pscustomobject]@{ Check='UAT-only CA is restricted to local UAT configuration'; Passed=$environmentMatches }) }
if (-not $Offline) {
    $handler = [System.Net.Http.HttpClientHandler]::new()
    $handler.AllowAutoRedirect = $false
    $client = [System.Net.Http.HttpClient]::new($handler)
    $client.Timeout = [TimeSpan]::FromSeconds(12)
    try {
        $uri = [Uri](Get-Setting 'VNPT_SMARTCA_BASE_URL' 'https://rmgateway.vnptit.vn/sca/sp769')
        if ($uri.Scheme -ne 'https' -or -not [string]::IsNullOrEmpty($uri.UserInfo)) { throw 'Invalid HTTPS URL' }
        # Connectivity only: no SP credentials, identity, certificate registration or signing request is sent.
        $request = [System.Net.Http.HttpRequestMessage]::new([System.Net.Http.HttpMethod]::Head, $uri)
        $response = $client.SendAsync($request).GetAwaiter().GetResult()
        $report.Add([pscustomobject]@{ Check="HTTPS connection (HTTP $([int]$response.StatusCode); authentication not tested)"; Passed=$true })
        $response.Dispose(); $request.Dispose()
    } catch {
        $report.Add([pscustomobject]@{ Check='HTTPS connection failed: check VNPT TLS certificate and network'; Passed=$false })
        $reason=$_.Exception
        while ($null -ne $reason.InnerException) { $reason=$reason.InnerException }
        Write-Host ('Connection diagnostic: '+$reason.Message)
    } finally { $client.Dispose(); $handler.Dispose() }
}
$report | Format-Table -AutoSize
Write-Host 'This check does not verify SP authentication or sign a contract. Use your own verified SmartRental profile to retrieve certificates.'
if (-not $trusted) { Write-Host 'Obtain the UAT CA from VNPT, independently verify its fingerprint, then set VNPT_SMARTCA_TRUSTED_CERTIFICATES_PEM. Do not auto-trust certificates returned by the API.' }
if (@($report | Where-Object { -not $_.Passed }).Count -gt 0) { exit 1 }
