#requires -Version 5.1
# Offline HTTP response double. No registry, printer, profile or server access.
$ErrorActionPreference='Stop'
Add-Type -AssemblyName System.Net.Http
$source=[IO.File]::ReadAllText((Join-Path $PSScriptRoot 'ativar.ps1'))
$tokens=$null
$errors=$null
$tree=[Management.Automation.Language.Parser]::ParseInput($source,[ref]$tokens,[ref]$errors)
if ($errors) { throw 'Parser failure' }
foreach ($fn in $tree.EndBlock.Statements) {
    if ($fn -is [Management.Automation.Language.FunctionDefinitionAst] -and
        $fn.Name -in @('Request-Final','Check-Profile','Verify')) {
        . ([scriptblock]::Create($fn.Extent.Text))
    }
}
function Note($text) { if ($text.Length -gt 120) {throw 'unsafe diagnostic'} }
$origin='https://example.invalid'
$keys=@('cozinha','bar')
$http=New-Object PSObject
$http | Add-Member ScriptMethod SendAsync {
    $r=[Net.Http.HttpResponseMessage]::new([Net.HttpStatusCode]::OK)
    $r.Content=[Net.Http.StringContent]::new($script:payload,[Text.Encoding]::UTF8,'application/json')
    $task=[Threading.Tasks.TaskCompletionSource[Net.Http.HttpResponseMessage]]::new()
    $task.SetResult($r)
    return $task.Task
}
$rows=foreach ($i in 1..207) {
    $key=if ($i -le 37) {'cozinha'} elseif ($i -le 53) {'bar'} else {''}
    $image=if ($i -le 117) {'data:image/jpeg;base64,'+('A'*131072)} else {''}
    @{id=$i;code="CONSUMER-$i";station=$key;print_ticket=[bool]$key;image=$image
      name=('Caf'+[char]233);options=@(@{items=@(@{name='test'})})}
}
$script:payload=ConvertTo-Json -InputObject $rows -Depth 10 -Compress
$script:reason='catalog'
$products=@(Request-Final '/api/products')
if ($products.Count -ne 207) {throw 'bad count'}
if ($script:reason -match 'JSON') {throw 'stale JSON context'}
$items=@(Request-Final '/api/products')
if (@($items | Where-Object {$_.image}).Count -ne 117 -or $items[0].name -cne ('Caf'+[char]233) -or $items[0].options[0].items[0].name -ne 'test') {throw 'bad payload'}
function Read-Startup {throw [UnauthorizedAccessException]::new()}
try { Check-Profile 'cozinha'; throw 'access error ignored' } catch [UnauthorizedAccessException] {
    if ($script:reason -notmatch 'HKCU') {throw 'incorrect attribution'}
}
$script:payload='[]'
if (@(Request-Final '/empty').Count) {throw 'empty array'}
$script:payload='[{"id":1}]'
if (@(Request-Final '/single').Count -ne 1) {throw 'single element'}
$script:payload='[}'
$blocked=$false
try { $null=Request-Final '/broken' } catch { $blocked=$script:reason -match '/broken - conversao JSON' }
if (!$blocked) {throw 'malformed input'}
Write-Output 'PASS: 207 products, 117 inline payloads, UTF8, nested arrays, registry failure after success, malformed JSON'
