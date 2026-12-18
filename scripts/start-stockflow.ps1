# F01/F02/F22. Start the repository's Node and Vite entry points directly.
[CmdletBinding()]
param([switch]$Open)
. "$PSScriptRoot\local\common.ps1"
Initialize-StockFlow
$key = Read-StockFlowKey app
[void](Invoke-StockFlowOperator start)
$started = @()
try {
    foreach ($service in $Services) {
        $running = Get-StockFlowProcess $service
        $listeners = @(Get-NetTCPConnection -LocalPort $service.Port -State Listen -ErrorAction SilentlyContinue)
        if ($listeners.Count -and (!$running -or $listeners.Count -ne 1 -or $listeners[0].OwningProcess -ne $running.Id -or $listeners[0].LocalAddress -ne '127.0.0.1')) {
            throw "Port $($service.Port) is in use. Stop the conflicting service yourself."
        }
        if (!$running) {
            $token = [guid]::NewGuid().ToString('N')
            $info = New-StockFlowProcess "--title=stockflow-$token $($service.Command)" (Join-Path $Root $service.Name)
            if ($service.Name -eq 'backend') {
                $info.EnvironmentVariables['HOST'] = '127.0.0.1'
                $info.EnvironmentVariables['PORT'] = '3000'
                $info.EnvironmentVariables['APP_ORIGIN'] = $Origin
                $info.EnvironmentVariables['COPILOT_MODE'] = 'off'
                $info.EnvironmentVariables['DATABASE_URL'] = "postgresql://stockflow_app:$key@127.0.0.1:5433/stockflow_synthetic_dev?sslmode=disable"
            } else {
                $info.EnvironmentVariables['DEV_API_ORIGIN'] = 'http://127.0.0.1:3000'
            }
            $running = [Diagnostics.Process]::Start($info)
            $started += $running
            @{id=$running.Id; ticks=$running.StartTime.ToUniversalTime().Ticks.ToString(); token=$token} |
                ConvertTo-Json | Set-Content -LiteralPath (Join-Path $State ($service.Name + '.json'))
        }
        $base = "http://127.0.0.1:$($service.Port)"
        foreach ($path in '/health/live','/health/ready') {
            $deadline = [DateTime]::UtcNow.AddSeconds(40)
            do {
                if ($running.HasExited) { throw "$($service.Name) exited. Check port $($service.Port) and the locked installation." }
                try {
                    $response = Invoke-WebRequest -UseBasicParsing -Uri ($base+$path) -TimeoutSec 3 -MaximumRedirection 0
                    if ($response.StatusCode -eq 200) { break }
                } catch {
                    if ([DateTime]::UtcNow -ge $deadline) { throw "Failed $base$path. Check Docker, schema 14 and runtime privileges." }
                    Start-Sleep -Milliseconds 500
                }
            } while ($true)
        }
    }
    [void](Invoke-WebRequest -UseBasicParsing -Uri "$Origin/?staff" -TimeoutSec 5)
    Write-Host "StockFlow ready at $Origin/   Staff $Origin/?staff   API http://127.0.0.1:3000"
    if ($Open) { Start-Process "$Origin/?staff" }
} catch {
    foreach ($process in $started) { if (!$process.HasExited) { $process.Kill() } }
    throw
}
