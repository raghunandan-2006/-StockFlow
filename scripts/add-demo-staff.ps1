# F01-F03. Interactive, local synthetic accounts only.
. "$PSScriptRoot\local\common.ps1"
. "$PSScriptRoot\local\prompt.ps1"
if (!(Get-StockFlowProcess $Services[0])) { throw 'Start the dedicated StockFlow API first.' }
$keys = @{}
try {
    foreach ($role in 'owner','manager','cashier') {
        do {
            $first, $second = Read-StockFlowPassword -Role $role
            if (!$first) { Write-Host 'Cancelled before sign-in.'; return }
            try { $value = [Net.NetworkCredential]::new('', $first).Password }
            finally { $first.Dispose(); $second.Dispose() }
            $valid = !($keys.Values -ccontains $value) -and $value.Trim().Length -ge 10 -and $value.Length -le 128 -and ($value.ToCharArray() | Sort-Object -Unique -CaseSensitive).Count -ge 5
            if (!$valid) { [void][Windows.Forms.MessageBox]::Show("Choose a different passphrase for each account. Use 15-128 characters with at least five distinct characters.") }
        } until ($valid)
        $keys[$role] = $value
        $value = $null
    }
    $info = New-StockFlowProcess 'scripts/local/demo-staff.mjs' $Root
    $info.RedirectStandardInput = $true
    $process = [Diagnostics.Process]::Start($info)
    try {
        $payload = [Text.Encoding]::UTF8.GetBytes((ConvertTo-Json $keys -Compress))
        $process.StandardInput.BaseStream.Write($payload,0,$payload.Length)
        $process.StandardInput.Close()
        $process.WaitForExit()
        if ($process.ExitCode) { throw 'Demo staff setup incomplete.' }
    } finally { $process.Dispose() }
} finally {
    if ($payload) { [Array]::Clear($payload,0,$payload.Length) }
    $keys.Clear()
}
