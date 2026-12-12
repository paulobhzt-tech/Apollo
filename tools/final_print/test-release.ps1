# Offline only, no Windows, printer or network access.
$ErrorActionPreference='Stop'
$s=[IO.File]::ReadAllText((Join-Path $PSScriptRoot 'liberar.ps1'))
$errors=$null
$tokens=$null
$tree=[Management.Automation.Language.Parser]::ParseInput($s,[ref]$tokens,[ref]$errors)
if ($errors) { throw 'syntax' }
foreach ($fn in $tree.EndBlock.Statements) {
    if ($fn -is [Management.Automation.Language.FunctionDefinitionAst] -and $fn.Name -in @('Verify','Read-FirstOrder','Send-FirstOrder','Check-Bar')) {
        . ([scriptblock]::Create($fn.Extent.Text))
    }
}
$keys=@('cozinha','bar')
$firstId='aaaaaaaa-0000-0000-0000-000000000001'
$secondId='bbbbbbbb-0000-0000-0000-000000000002'
$expected=@{}
$expected[$firstId]=3
$expected[$secondId]=1
function Note($text) {}
function Check-Queue {}
function Confirm-Local($question,$word) {}
function Send-Paper($lines,$title) {
    if ($lines -match 'private') { throw 'silent item' }
    $script:jobs+=$title
    if ($script:fail -and $jobs.Count -eq 2) { throw 'paper jam' }
}
function Request-Final($path,$body) {
    if ($path -eq '/api/print/unresolved') { return }
    if ($null -eq $body) { return $rows }
    $id=$path.Split('/')[4]
    $t=$rows | Where-Object { $_.id -eq $id }
    if ($path -like '*/print-attempt' -and !$t.print_attempts) {
        $a=[pscustomobject]@{state='processing';id='a';station='cozinha'}
        $t.print_attempts=@($a)
        return $a
    }
    if ($path -like '*/print-result') {
        $t.print_attempts[0].state=$body.outcome
        if ($body.outcome -eq 'operator_confirmed') { $t.printed=@('cozinha') }
        return $t
    }
    throw 'unexpected write'
}
foreach ($fail in @($false,$true)) {
    $jobs=@()
    $rows=foreach ($id in @($firstId,$secondId)) {
        $items=@(foreach ($i in 1..$expected[$id]) { @{station='cozinha';name='item';qty=1;print_ticket=$true} })
        $items+=@{station='cozinha';name='private';qty=1;print_ticket=$false}
        [pscustomobject]@{id=$id;source='mesa';order_id='abc';order_number=1;label='Mesa 1';status='novo';items=$items;printed=@();print_attempts=@();audit_events=@()}
    }
    $parts=@(Read-FirstOrder)
    if ($parts.Count -ne 2) {throw 'grouping'}
    try { foreach ($part in $parts) { Send-FirstOrder $part } } catch { if (!$fail) {throw} }
    $blocked=$false
    try { $pending=@(Read-FirstOrder) } catch { $blocked=$true }
    if ($fail) {
        if (!$blocked -or $jobs.Count -ne 2 -or $rows[0].print_attempts[0].state -ne 'indeterminate') {throw 'retry'}
    } elseif ($blocked -or $pending.Count -or @($jobs | Sort-Object -Unique).Count -ne 4) {throw 'duplicate'}
}
Write-Output 'PASS two kitchen tickets, four distinct jobs, silent items, replay and uncertain output'
