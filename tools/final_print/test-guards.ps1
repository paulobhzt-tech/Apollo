# No network, disk profile, printer or real ticket access.
$ErrorActionPreference='Stop'
$source=[IO.File]::ReadAllText((Join-Path $PSScriptRoot 'ativar.ps1'))
$tokens=$null
$errors=$null
$tree=[Management.Automation.Language.Parser]::ParseInput($source,[ref]$tokens,[ref]$errors)
if ($errors) { throw 'Parser failure' }
foreach ($fn in $tree.EndBlock.Statements) {
    if ($fn -is [Management.Automation.Language.FunctionDefinitionAst] -and
        $fn.Name -in @('Read-FirstOrder','Send-FirstOrder','Verify','Assert-Routes')) {
        . ([scriptblock]::Create($fn.Extent.Text))
    }
}
$keys=@('cozinha','bar')
$script:events=@()
$script:fault=$false
$script:counter=0
function Note($text) {}
function Confirm-Local($question,$word) {}
function Check-Queue {}
function Send-Paper($lines,$title) {
    $script:counter++
    if (($lines -join ' ') -match 'forbidden') {throw 'silent item leaked'}
    if ($script:fault -and $script:counter -eq 2) {throw 'paper fault'}
}
function Request-Final($path,$body) {
    if ($path -eq '/api/products') {return $script:catalog}
    if ($path -like '*/print-attempt') {
        if ($script:events.Count) {throw 'duplicate'}
        $a=[pscustomobject]@{station=$body.station;state='processing';id='a'}
        $script:events+=$a
        $script:ticket.print_attempts=@($a)
        return $a
    }
    if ($path -like '*/print-result') {
        $script:events[0].state=$body.outcome
        if ($body.outcome -eq 'operator_confirmed') { $script:ticket.printed=@($body.station) }
        return $script:ticket
    }
    return $script:ticket
}
$script:catalog=foreach ($i in 1..207) {
    $key=if ($i -le 37) {'cozinha'} elseif ($i -le 53) {'bar'} else {''}
    [pscustomobject]@{id=$i;code="CONSUMER-$i";station=$key;print_ticket=[bool]$key}
}
Assert-Routes
$script:catalog[60].print_ticket=$true
$blocked=$false
try { Assert-Routes } catch { $blocked=$true }
if (!$blocked) {throw 'bad routing accepted'}
foreach ($fault in @($false,$true)) {
    $script:counter=0
    $script:events=@()
    $script:ticket=[pscustomobject]@{
        id='t';order_id='o';order_number=1;label='Mesa 1';status='novo';printed=@();print_attempts=@()
        items=@(@{station='cozinha';print_ticket=$true;name='item';qty=1},@{station='cozinha';print_ticket=$false;name='forbidden';qty=1})
    }
    $parts=@(Read-FirstOrder)
    if ($parts.Count -ne 1 -or $parts[0].Items.Count -ne 1) {throw 'invalid items'}
    try { Send-FirstOrder $parts[0] } catch { if (!$fault) {throw} }
    $refused=$false
    try { $remaining=@(Read-FirstOrder) } catch { $refused=$true }
    if ($fault -and (!$refused -or $events[0].state -ne 'indeterminate')) {throw 'unsafe retry'}
    if (!$fault -and ($refused -or $remaining.Count -or $events[0].state -ne 'operator_confirmed')) {throw 'unsafe duplicate'}
    if ($counter -ne 2 -or $events.Count -ne 1) {throw 'invalid submissions'}
}
Write-Output 'PASS: routing, silent items, two jobs, replay and second-copy failure'
