# No network, disk profile, printer or real ticket access.
$ErrorActionPreference='Stop'
$source=[IO.File]::ReadAllText((Join-Path $PSScriptRoot 'ativar.ps1'))
$tokens=$null
$errors=$null
$tree=[Management.Automation.Language.Parser]::ParseInput($source,[ref]$tokens,[ref]$errors)
if ($errors) { throw 'Parser failure' }
foreach ($fn in $tree.EndBlock.Statements) {
    if ($fn -is [Management.Automation.Language.FunctionDefinitionAst] -and
        $fn.Name -in @('Read-Tickets','Verify','Request-Final')) {
        . ([scriptblock]::Create($fn.Extent.Text))
    }
}
$keys=@('cozinha','bar')
$blocked=$false
try { Request-Final '/api/kds/tickets/test/print-attempt' @{} } catch { $blocked=$script:reason -eq 'Gravacao fora do escopo' }
if (!$blocked) {throw 'ticket mutation allowed'}
$script:notes=@()
function Note($text) { $script:notes+=$text }
$rowsFixture=foreach ($i in 1..4) {
    $station=@('cozinha','cozinha','bar','churrasqueira')[$i-1]
    [pscustomobject]@{id="t$i";order_id='one';order_number=1;label='Mesa 1';status='novo'
        items=@(@{station=$station;print_ticket=$true;name='private'},@{station='forno';print_ticket=$false})
        print_attempts=@(@{station=$station;state='indeterminate'});printed=@()}
}
function Request-Final($path,$body) {
    if ($null -ne $body) { throw 'write' }
    return $rowsFixture
}
$before=ConvertTo-Json $rowsFixture -Depth 10
Read-Tickets
if ((ConvertTo-Json $rowsFixture -Depth 10) -cne $before) {throw 'changed ticket'}
if (!($notes -match 'tickets=4 mesmo_setor_em_tickets_distintos=1 fora_do_escopo=1') -or
    ($notes -match 'private') -or @($notes -match 'estado=com_tentativa').Count -ne 4) {throw 'bad diagnosis'}
if ($source -match 'SubmitEpson|Native start|Native autostart|print-attempt|print-result|terminal/next') {throw 'dispatch reachable'}
Write-Output 'PASS: repeated reads, distinct tickets, off-scope, silent items, attempts preserved, no dispatch'
