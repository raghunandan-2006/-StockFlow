# F01/F02. Fixed local commands only. Credentials travel on redirected standard input.
. "$PSScriptRoot\..\local\common.ps1"
$State = Join-Path $Root '.secrets\stockflow-retail'
git -C $Root check-ignore -q .secrets/stockflow-retail/app.dpapi
if ($LASTEXITCODE) { throw 'Expected private retail state to be ignored.' }
$RetailLogins = @('synthetic.owner0','synthetic.manager1','synthetic.manager2','synthetic.cashier3','synthetic.cashier4','synthetic.cashier5')
function Invoke-RetailOperator([ValidateSet('setup','access')][string]$Action, [hashtable]$Payload) {
    $info = New-StockFlowProcess "scripts/market/$Action.mjs" $Root
    $info.RedirectStandardInput = $true
    $process = [Diagnostics.Process]::Start($info)
    try {
        $bytes = [Text.Encoding]::UTF8.GetBytes((ConvertTo-Json $Payload -Compress))
        $process.StandardInput.BaseStream.Write($bytes,0,$bytes.Length)
        $process.StandardInput.Close()
        $process.WaitForExit()
        if ($process.ExitCode) { throw 'Retail operation stopped. No reset performed.' }
    } finally { $process.Dispose() }
}
