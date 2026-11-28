$ErrorActionPreference = "Stop"
$repoRoot = (Resolve-Path (Join-Path $PSScriptRoot "..\..")).Path
Set-Location $repoRoot

$envFile = Join-Path $repoRoot ".env.local"
if (-not (Test-Path $envFile)) {
    Copy-Item (Join-Path $repoRoot ".env.local.example") $envFile
    Write-Host "Created .env.local — set SMS_GATEWAY_HUB_API_KEY and run again."
    exit 1
}

Get-Content $envFile | ForEach-Object {
    $line = $_.Trim()
    if ($line -eq "" -or $line.StartsWith("#")) { return }
    $i = $line.IndexOf("=")
    if ($i -lt 1) { return }
    Set-Item -Path ("Env:" + $line.Substring(0, $i).Trim()) -Value $line.Substring($i + 1).Trim()
}

if ([string]::IsNullOrWhiteSpace($env:SMS_GATEWAY_HUB_API_KEY)) {
    Write-Host "Edit .env.local and set SMS_GATEWAY_HUB_API_KEY (from Hub APICodes)."
    exit 1
}

$gatewayJar = Join-Path $repoRoot "gateway\api-gateway\target\api-gateway-1.0.0-SNAPSHOT.jar"
$userJar = Join-Path $repoRoot "services\user-service\target\user-service-1.0.0-SNAPSHOT.jar"
if (-not (Test-Path $userJar)) { mvn -pl gateway/api-gateway,services/user-service -am package -DskipTests }

Get-NetTCPConnection -LocalPort 8081,8080 -ErrorAction SilentlyContinue | ForEach-Object { Stop-Process -Id $_.OwningProcess -Force -ErrorAction SilentlyContinue }
Start-Sleep -Seconds 2

Start-Process java -ArgumentList "-jar", $userJar -WorkingDirectory $repoRoot
Start-Sleep -Seconds 12
Start-Process java -ArgumentList "-jar", $gatewayJar -WorkingDirectory $repoRoot
Write-Host "Started user-service + api-gateway with SMS env from .env.local"
