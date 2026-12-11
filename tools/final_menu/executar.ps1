param([Parameter(Mandatory=$true)][string]$Pacote,[Parameter(Mandatory=$true)][string]$Hash,[switch]$Reverter)
$ErrorActionPreference='Stop'
$Hash=$Hash.ToLowerInvariant()
if($Hash -notmatch '^[a-f0-9]{64}$' -or (Get-FileHash -LiteralPath $Pacote -Algorithm SHA256).Hash -ne $Hash){throw 'Pacote divergente'}
$sha='96b41ee8acfc375abadafba946e6bb1e3b60b71a'
$site='https://final.apollo-pdv.com'
function CheckFinalMenu {
 $h=Invoke-RestMethod "$site/api/health/ready" -MaximumRedirection 0 -TimeoutSec 15
 $b=Invoke-RestMethod "$site/build-integrity.json" -MaximumRedirection 0 -TimeoutSec 15
 if($h.status -ne 'ready' -or $h.components.database -ne 'reachable' -or $h.components.indexes -ne 'healthy' -or $b.commit -ne $sha){throw 'Destino ou prontidao divergente'}
}
CheckFinalMenu
$ssh=Read-Host 'Alias SSH ja validado ou usuario@host (porta 22022)'
if($ssh -notmatch '^(?:[a-zA-Z0-9_][a-zA-Z0-9_.-]*@)?[a-zA-Z0-9][a-zA-Z0-9_.-]*$'){throw 'Alias invalido'}
$mode=if($Reverter){'undo'}else{'apply'}
$checkpoint=Join-Path $env:LOCALAPPDATA ('ApolloQA\menu-'+[guid]::NewGuid().ToString('N'))
New-Item -Type Directory -Path $checkpoint | Out-Null
$log=Join-Path $checkpoint 'resultado.txt'
Write-Host "Checkpoint Windows $checkpoint"
$bytes=[IO.File]::ReadAllBytes((Resolve-Path -LiteralPath $Pacote).Path)
$payload=[Convert]::ToBase64String($bytes)
$launch="import sys,io,zipfile,hashlib,base64,runpy;raw=sys.stdin.buffer.read();data=base64.b64decode(raw.strip(),validate=True);sys.exit(2) if hashlib.sha256(data).hexdigest()!='$Hash' else None;sys.stdin=io.TextIOWrapper(io.BytesIO(raw));exec(compile(zipfile.ZipFile(io.BytesIO(data)).read('host.py'),'host.py','exec'))"
$code=[Convert]::ToBase64String([Text.Encoding]::ASCII.GetBytes($launch))
$cmd="if test `$(id -u) = 0; then P=; else P='sudo -n'; fi; `$P python3 -c 'import sys,base64;exec(base64.b64decode(sys.argv.pop()))' $Hash $mode $code"
$payload | & ssh.exe -T -p 22022 -o StrictHostKeyChecking=yes -o UpdateHostKeys=no -o ForwardAgent=no -o ClearAllForwardings=yes -o ServerAliveInterval=15 -o ServerAliveCountMax=4 $ssh $cmd | Tee-Object -FilePath $log
if($LASTEXITCODE -ne 0){throw 'Etapa remota interrompida. Confira o checkpoint antes de prosseguir.'}
CheckFinalMenu
Write-Host 'HTTPS externo confirmado. Mantenha vendas suspensas ate a conferencia visual e backup externo.'
