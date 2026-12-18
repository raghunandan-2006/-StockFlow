# F01/F02/F22. Manage an existing, verified retail demonstration only.
[CmdletBinding()]
param([switch]$Open, [switch]$Stop)
. "$PSScriptRoot\local\common.ps1"
$State = Join-Path $Root '.secrets\stockflow-retail'
$Origin = 'http://localhost:5183'
$Service = @{ Name = 'retail'; Port = 5183; Command = 'scripts/market/server.mjs' }
if (!(Test-Path -LiteralPath (Join-Path $State 'verified.json') -PathType Leaf)) {
    throw 'No verified realistic demo. This launcher cannot create a database or accounts.'
}
$verified = Get-Content -LiteralPath (Join-Path $State 'verified.json') -Raw | ConvertFrom-Json
if ($verified.container -notmatch '^[a-f0-9]{64}$' -or $verified.bills -ne 750) { throw 'Invalid review record.' }
if ($env:DOCKER_HOST -or (docker context inspect --format '{{.Endpoints.docker.Host}}') -notmatch '^npipe:////\./pipe/(dockerDesktopLinuxEngine|docker_engine)$') {
    throw 'Select the local Docker Desktop Linux context.'
}
$containers = docker inspect --type container stockflow-retail-db | ConvertFrom-Json
if ($LASTEXITCODE -or $containers.Count -ne 1) { throw 'Expected exactly one retail container.' }
$db = $containers[0]
if ($db.Id -ne $verified.container -or $db.Mounts.Count -ne 1 -or $db.Mounts[0].Type -ne "volume" -or
    @($db.HostConfig.PortBindings.PSObject.Properties).Count -ne 1 -or
    $db.Mounts[0].Name -ne 'stockflow-retail-data' -or $db.Mounts[0].Destination -ne '/var/lib/postgresql/data' -or
    $db.HostConfig.PortBindings.'5432/tcp'.Count -ne 1 -or
    $db.HostConfig.PortBindings.'5432/tcp'[0].HostIp -ne '127.0.0.1' -or
    $db.HostConfig.PortBindings.'5432/tcp'[0].HostPort -ne '5434') {
    throw 'Unexpected retail container, volume or port.'
}
if ($Stop) {
    Stop-StockFlowService $Service
    if ($db.State.Running) {
        docker stop $db.Id | Out-Null
        if ($LASTEXITCODE) { throw 'Could not stop the retail database.' }
    }
    return
}
$key = Read-StockFlowKey app
$running = Get-StockFlowProcess $Service
$listeners = @(Get-NetTCPConnection -LocalPort 5183 -State Listen -ErrorAction SilentlyContinue)
if ($listeners.Count -and (!$running -or $listeners.Count -ne 1 -or $listeners[0].OwningProcess -ne $running.Id -or $listeners[0].LocalAddress -ne '127.0.0.1')) {
    throw 'Port 5183 in use by another service.'
}
if (!$db.State.Running) {
    docker start $db.Id | Out-Null
    if ($LASTEXITCODE) { throw 'Could not start the retail database.' }
}
$deadline = [DateTime]::UtcNow.AddSeconds(45)
do {
    docker exec $db.Id pg_isready -q -h 127.0.0.1 -U postgres -d stockflow_retail_demo
    if (!$LASTEXITCODE) { break }
    if ([DateTime]::UtcNow -ge $deadline) { throw 'Retail database did not become ready.' }
    Start-Sleep -Milliseconds 500
} while ($true)
if (!$running) {
    $token = [guid]::NewGuid().ToString('N')
    $info = New-StockFlowProcess "--title=stockflow-$token $($Service.Command)" $Root
    $info.RedirectStandardInput = $true
    $running = [Diagnostics.Process]::Start($info)
    $running.StandardInput.WriteLine($key)
    $running.StandardInput.Close()
    @{id=$running.Id; ticks=$running.StartTime.ToUniversalTime().Ticks.ToString(); token=$token} |
        ConvertTo-Json | Set-Content -LiteralPath (Join-Path $State 'retail.json')
}
do {
    if ($running.HasExited) { throw 'Retail demo exited. Check verification and runtime privileges.' }
    try {
        [void](Invoke-WebRequest -UseBasicParsing -Uri "$Origin/health/ready" -TimeoutSec 3 -MaximumRedirection 0)
        [void](Invoke-WebRequest -UseBasicParsing -Uri "$Origin/staff" -TimeoutSec 3 -MaximumRedirection 0)
        break
    } catch {
        if ([DateTime]::UtcNow -ge $deadline) { throw 'Retail demo did not become ready.' }
        Start-Sleep -Milliseconds 500
    }
} while ($true)
Write-Host "StockFlow synthetic supermarket at $Origin/staff"
if ($Open) { Start-Process "$Origin/staff" }
