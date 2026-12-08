$ErrorActionPreference = 'Stop'
# Extract only public CA certificates from the VNPT response selected in the browser.
# Never persist the complete response, credentials, or subscriber certificate.
$selected = Get-Clipboard -Raw
if ($selected -notmatch '"user_certificates"' -or $selected -notmatch '"status_code"') {
    throw 'Clipboard khong chua JSON chung thu VNPT. Can sao chep lai phan hoi get_certificate.'
}
$start = [regex]::Match($selected, '\{\s*"(?:success|status_code)"\s*:')
if (-not $start.Success) { throw 'Khong tim thay JSON phan hoi VNPT.' }
$depth=0; $quoted=$false; $escaped=$false; $end=-1
for ($i=$start.Index; $i -lt $selected.Length; $i++) {
    $char=$selected[$i]
    if ($quoted) {
        if ($escaped) { $escaped=$false }
        elseif ($char -eq '\') { $escaped=$true }
        elseif ($char -eq '"') { $quoted=$false }
        continue
    }
    if ($char -eq '"') { $quoted=$true }
    elseif ($char -eq '{') { $depth++ }
    elseif ($char -eq '}') { $depth--; if ($depth -eq 0) { $end=$i; break } }
}
if ($end -lt 0) { throw 'JSON phan hoi chua day du.' }
$response = $selected.Substring($start.Index,$end-$start.Index+1) | ConvertFrom-Json
$selected=$null
for ($level=0; $level -lt 5 -and $null -ne $response.responseBody; $level++) { $response=$response.responseBody }
if ($response.status_code -ne 200) { throw 'Phan hoi VNPT khong thanh cong.' }
$folder=Join-Path $PSScriptRoot 'trust\unverified'
$results=[System.Collections.Generic.List[object]]::new()
$number=0
foreach ($subscriber in @($response.data.user_certificates)) {
    $number++
    foreach ($field in @('root_cert','ca_cert')) {
        $encoded=[string]$subscriber.chain_data.$field
        if ([string]::IsNullOrWhiteSpace($encoded)) { continue }
        if ($encoded.Contains('BEGIN CERTIFICATE')) { $pem=$encoded.Trim()+"`n" }
        else { $pem="-----BEGIN CERTIFICATE-----`n"+($encoded -replace '\s','')+"`n-----END CERTIFICATE-----`n" }
        $der=[regex]::Match($pem,'(?s)-----BEGIN CERTIFICATE-----(.*?)-----END CERTIFICATE-----')
        if (-not $der.Success) { throw 'Dinh dang CA khong hop le.' }
        $base64=($der.Groups[1].Value -replace '\s','')
        $certificate=[System.Security.Cryptography.X509Certificates.X509Certificate2]::new([Convert]::FromBase64String($base64))
        $ca=$certificate.Extensions | Where-Object { $_ -is [System.Security.Cryptography.X509Certificates.X509BasicConstraintsExtension] } | Select-Object -First 1
        if ($null -eq $ca -or -not $ca.CertificateAuthority) { throw 'Truong chuoi CA khong chua chung thu CA.' }
        New-Item -ItemType Directory -Force -Path $folder | Out-Null
        $path=Join-Path $folder "vnpt-uat-$number-$field.pem"
        [IO.File]::WriteAllText($path,$pem,[Text.Encoding]::ASCII)
        $results.Add([pscustomobject]@{
            Field=$field; File=$path; Subject=$certificate.Subject; Issuer=$certificate.Issuer
            ValidFrom=$certificate.NotBefore.ToUniversalTime().ToString('o'); ValidUntil=$certificate.NotAfter.ToUniversalTime().ToString('o')
            Sha256=$certificate.GetCertHashString([System.Security.Cryptography.HashAlgorithmName]::SHA256)
        })
        $certificate.Dispose()
    }
}
$response=$null
if ($results.Count -eq 0) { throw 'VNPT khong tra ve chung thu CA trong phan hoi nay.' }
$results | ConvertTo-Json -Depth 3
Write-Host 'CA candidates saved under trust/unverified. No backend trust settings or certificate stores have been changed.'
