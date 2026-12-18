# F01/F02. One-time handover from random local simulation passwords.
[CmdletBinding()]
param([switch]$Review, [switch]$All)
. "$PSScriptRoot\market\private.ps1"
. "$PSScriptRoot\local\prompt.ps1"
$service = @{ Name = 'retail'; Port = 5183; Command = 'scripts/market/server.mjs' }
function Assert-RetailServer {
    $running = Get-StockFlowProcess $service
    $ports = @(Get-NetTCPConnection -LocalPort 5183 -State Listen -ErrorAction SilentlyContinue)
    if (!$running -or $ports.Count -ne 1 -or $ports[0].OwningProcess -ne $running.Id -or $ports[0].LocalAddress -ne '127.0.0.1') {
        throw 'Start the verified retail service first.'
    }
}
Assert-RetailServer
$indices = if ($Review -or $All) { 0,1,3,2,4,5 } else { 0,1,3 }
foreach ($i in $indices) {
    $flag = Join-Path $State "claimed$i"
    if (Test-Path -LiteralPath $flag) { continue }
    $entry = @{ index = $i; current = Read-StockFlowKey "initial$i" }
    if (!$Review) {
        $values = @(Read-StockFlowPassword -RetailLogin $RetailLogins[$i])
        if ($values.Count -ne 2) { Write-Host 'Paused. Rerun this script to finish.'; return }
        $entry.password = [Net.NetworkCredential]::new('', $values[0]).Password
        foreach ($value in $values) { $value.Dispose() }
    }
    try {
        Assert-RetailServer
        Invoke-RetailOperator access @{ review = [bool]$Review; entries = @($entry) }
        if (!$Review) { [void](New-Item -ItemType File -Path $flag) }
    } finally { $entry.Clear() }
}
