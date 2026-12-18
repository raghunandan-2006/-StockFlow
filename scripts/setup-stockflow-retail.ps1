# F01/F02/F21. One-time approved setup on a new volume, using random initial secrets.
. "$PSScriptRoot\market\private.ps1"
Initialize-StockFlow
if (Test-Path -LiteralPath (Join-Path $State 'verified.json')) { throw 'Already installed. Use stockflow-retail.ps1.' }
if (!(Test-Path -LiteralPath (Join-Path $Root 'tmp\refinement\dated\history.json'))) { throw 'Run the disposable dated review first.' }
$accounts = @(foreach ($i in 0..5) { Read-StockFlowKey "initial$i" -Create })
Invoke-RetailOperator setup @{
    accounts = $accounts
    app = Read-StockFlowKey app -Create
    owner = Read-StockFlowKey owner -Create
    admin = Read-StockFlowKey admin -Create
}
