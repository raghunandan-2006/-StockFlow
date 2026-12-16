# F01-F16/F19-F22. Interactive setup for synthetic data only.
[CmdletBinding()]
param([switch]$PrepareOnly, [switch]$Window)
. "$PSScriptRoot\local\common.ps1"
Initialize-StockFlow
$keys = @{}
foreach ($name in 'app','owner','admin') { $keys[$name] = Read-StockFlowKey $name -Create }
$needed = Invoke-StockFlowOperator prepare $keys
if ($needed -and !$PrepareOnly) {
    Write-Host 'Synthetic Market / demo.owner. Choose a unique 15-128 character passphrase with at least five distinct characters.'
    if ($Window) {
        . "$PSScriptRoot\local\prompt.ps1"
        $first, $second = Read-StockFlowPassword
        if (!$first) { Write-Host 'Owner setup cancelled.'; return }
    } else {
        $first = Read-Host 'Owner password (hidden)' -AsSecureString
        $second = Read-Host 'Confirm password (hidden)' -AsSecureString
    }
    try {
        $keys.password = [Net.NetworkCredential]::new('', $first).Password
        if (![string]::Equals($keys.password,[Net.NetworkCredential]::new('', $second).Password)) { throw 'Passwords did not match.' }
        [void](Invoke-StockFlowOperator provision $keys)
    } finally {
        $keys.Clear()
        $first.Dispose()
        $second.Dispose()
    }
}
if (!$PrepareOnly) { & "$PSScriptRoot\start-stockflow.ps1" }
