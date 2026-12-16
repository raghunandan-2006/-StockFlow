# F02. Match recorded Node identity, creation time and per-launch token.
. "$PSScriptRoot\local\common.ps1"
Stop-StockFlowService $Services[1]
Stop-StockFlowService $Services[0]
[void](Invoke-StockFlowOperator stop)
Write-Host 'StockFlow stopped. Local database volume and protected credentials preserved.'
