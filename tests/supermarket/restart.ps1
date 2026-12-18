# F06–F16/F19/F21. Compare the verified demo before and after a full local restart.
[CmdletBinding()]
param()
$ErrorActionPreference = 'Stop'
$Root = Split-Path -Parent (Split-Path -Parent $PSScriptRoot)
$Launch = Join-Path $Root 'scripts\stockflow-retail.ps1'
$Evidence = Join-Path $Root 'tmp\refinement\retail'
function Get-RetailSnapshot {
    $rows = Get-Content -LiteralPath (Join-Path $PSScriptRoot 'balances.sql') -Raw |
        docker exec -i stockflow-retail-db psql -XAtq -v ON_ERROR_STOP=1 -U stockflow_owner -d stockflow_retail_demo
    if ($LASTEXITCODE) { throw 'Read-only balance check failed.' }
    $balances = ($rows -join '') | ConvertFrom-Json
    if ($balances.Count -ne 30) { throw 'Missing inventory dates or units.' }
    foreach ($row in $balances) {
        if ($row.discrepancies -ne 0 -or
            [math]::Abs($row.physical-$row.sellable-$row.expired-$row.held) -gt 0.00001) { throw 'Daily balance mismatch.' }
    }
    $stamp = @'
BEGIN READ ONLY;
SELECT json_build_object('products',(SELECT count(*) FROM product),'categories',(SELECT count(*) FROM category),
 'suppliers',(SELECT count(*) FROM supplier),'accounts',(SELECT count(*) FROM membership WHERE active),
 'orders',(SELECT count(*) FROM purchase_order),'receipts',(SELECT count(*) FROM goods_receipt),
 'bills',(SELECT count(*) FROM sale),'returns',(SELECT count(*) FROM return_item),'refunds',(SELECT count(*) FROM refund),
 'schema',public.stockflow_schema_version(),
 'paymentHash',(SELECT encode(sha256(convert_to(string_agg(row_to_json(p)::text,',' ORDER BY id),'UTF8')),'hex') FROM payment p),
 'refundHash',(SELECT encode(sha256(convert_to(string_agg(row_to_json(r)::text,',' ORDER BY id),'UTF8')),'hex') FROM refund r),
 'stockHash',(SELECT encode(sha256(convert_to(string_agg(row_to_json(m)::text,',' ORDER BY id),'UTF8')),'hex') FROM stock_movement m));
COMMIT;
'@ | docker exec -i stockflow-retail-db psql -XAtq -v ON_ERROR_STOP=1 -U stockflow_owner -d stockflow_retail_demo
    if ($LASTEXITCODE) { throw 'Read-only digest check failed.' }
    $facts = $stamp | ConvertFrom-Json
    $expected = @{products=150;categories=15;suppliers=12;accounts=6;orders=30;receipts=23;bills=750;returns=41;refunds=31;schema=15}
    foreach ($key in $expected.Keys) { if ($facts.$key -ne $expected[$key]) { throw "Unexpected $key count." } }
    return @{facts=$facts; balances=$balances} | ConvertTo-Json -Depth 5
}
& $Launch
$before = Get-RetailSnapshot
& $Launch -Stop
& $Launch
$after = Get-RetailSnapshot
if ($before -cne $after) { throw 'Retail data changed across restart.' }
$after | Set-Content -LiteralPath (Join-Path $Evidence 'restart.json') -Encoding UTF8
Write-Host 'PASS 15 daily inventory balances in each and kg, counts and payment, refund and movement hashes across restart.'
& (Join-Path $Root 'scripts\retail-passwords.ps1') -Review
