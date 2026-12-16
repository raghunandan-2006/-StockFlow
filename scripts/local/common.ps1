# F01/F02. Only the current Windows account can decrypt the local database keys.
$ErrorActionPreference = 'Stop'
$Root = Split-Path -Parent (Split-Path -Parent $PSScriptRoot)
$State = Join-Path $Root '.secrets\stockflow-local'
$Node = (Get-Command node.exe -CommandType Application).Source
$Origin = 'http://127.0.0.1:5173'
$Services = @(
    @{ Name = 'backend'; Port = 3000; Command = 'src/server.ts' },
    @{ Name = 'frontend'; Port = 5173; Command = '../node_modules/vite/bin/vite.js --host 127.0.0.1 --port 5173 --strictPort' }
)

function Initialize-StockFlow {
    if ((& $Node --version) -ne 'v26.15.0') { throw 'Use the Node version in .node-version.' }
    if (!(Get-Command docker.exe -ErrorAction SilentlyContinue)) { throw 'Docker Desktop is required.' }
    foreach ($file in 'prisma/build/index.js','vite/bin/vite.js','pg/package.json') {
        if (!(Test-Path -LiteralPath (Join-Path $Root "node_modules\$file"))) { throw 'Install the locked dependencies first. See docs/LOCAL.md.' }
    }
    git -C $Root check-ignore -q .secrets/stockflow-local/app.dpapi
    if ($LASTEXITCODE) { throw 'Expected Git to ignore local state.' }
    [void][IO.Directory]::CreateDirectory($State)
}

function Read-StockFlowKey([string]$Name, [switch]$Create) {
    $path = Join-Path $State "$Name.dpapi"
    if (!(Test-Path -LiteralPath $path)) {
        if (!$Create) { throw 'Local state is missing. Run setup-stockflow-local.ps1.' }
        $bytes = New-Object byte[] 32
        $rng = [Security.Cryptography.RandomNumberGenerator]::Create()
        try { $rng.GetBytes($bytes) } finally { $rng.Dispose() }
        $hex = [BitConverter]::ToString($bytes).Replace('-','').ToLowerInvariant()
        $encrypted = ConvertFrom-SecureString (ConvertTo-SecureString $hex -AsPlainText -Force)
        New-Item -ItemType File -Path $path -Value $encrypted | Out-Null
    }
    $secure = ConvertTo-SecureString (Get-Content -LiteralPath $path -Raw)
    return [Net.NetworkCredential]::new('', $secure).Password
}

function New-StockFlowProcess($Arguments, $Folder) {
    $info = [Diagnostics.ProcessStartInfo]::new($Node, $Arguments)
    $info.WorkingDirectory = $Folder
    $info.UseShellExecute = $false
    $info.CreateNoWindow = $true
    foreach ($key in @($info.EnvironmentVariables.Keys)) {
        if ($key -match '^(PG|DATABASE_|DIRECT_|TEST_DATABASE|ML_|COPILOT_|STOCKFLOW_|VITE_|NODE_|PRISMA_|DEV_API_ORIGIN|TRUSTED_PROXY_IP|DB_POOL_MAX|APP_ORIGIN|CORS_ORIGINS|PUBLIC_WORKSPACE_NAME|POSTGRES_)') {
            $info.EnvironmentVariables.Remove($key)
        }
    }
    $info.EnvironmentVariables['NODE_ENV'] = 'development'
    return $info
}

function Invoke-StockFlowOperator([string]$Mode, [hashtable]$Values = @{}) {
    $info = New-StockFlowProcess "scripts/local/operator.mjs $Mode" $Root
    $info.RedirectStandardInput = $true
    $info.RedirectStandardOutput = $true
    $process = [Diagnostics.Process]::Start($info)
    try {
        $payload = [Text.Encoding]::UTF8.GetBytes((ConvertTo-Json $Values -Compress))
        $process.StandardInput.BaseStream.Write($payload,0,$payload.Length)
        $process.StandardInput.Close()
        $output = $process.StandardOutput.ReadToEnd()
        $process.WaitForExit()
        Write-Host $output.Trim()
        if ($process.ExitCode) { throw "StockFlow $Mode failed. No reset performed." }
        return $output.Contains('Owner input required')
    } finally { $process.Dispose() }
}

function Get-StockFlowProcess($Service) {
    $file = Join-Path $State ($Service.Name + '.json')
    if (!(Test-Path -LiteralPath $file)) { return }
    $record = Get-Content -LiteralPath $file -Raw | ConvertFrom-Json
    $running = Get-Process -Id ([int]$record.id) -ErrorAction SilentlyContinue
    if (!$running -or $running.StartTime.ToUniversalTime().Ticks.ToString() -ne $record.ticks) { return }
    $line = (Get-CimInstance Win32_Process -Filter "ProcessId=$($running.Id)").CommandLine
    if ($running.Path -ne $Node -or !$line.EndsWith("--title=stockflow-$($record.token) $($Service.Command)")) {
        throw 'Unexpected process identity. Refusing to manage it.'
    }
    return $running
}

function Stop-StockFlowService($Service) {
    $running = Get-StockFlowProcess $Service
    if ($running) {
        $running.Kill()
        if (!$running.WaitForExit(10000)) { throw "Could not stop $($Service.Name)." }
    }
}
