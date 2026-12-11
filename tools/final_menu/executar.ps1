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
$base='https://raw.githubusercontent.com/paulobhzt-tech/Apollo/bdbb8267e8cee0e02fb7171e9273c5ce249381b3/tools/final_menu'
$digests=[ordered]@{
 'host.py'='41d2b5b7ed7677e72ef767c7a26beb53bd5fc2c110c20f433e5d63033a35e617'
 'engine.py'='b898f4b965310b9d1d97cbd2ec6bc222749b2fa95a405255c9efd8bf3fb88e93'
 'demo.json'='7567992e3d7b02add3823102ae7d680ab02e4d9e973c493eb94d88a52842718a'
 'dados.zip'=$Hash
}
$remote='set -eu; umask 077; folder=$(mktemp -d /var/tmp/apollo-menu.XXXXXXXXXX); cd $folder; '
$parts=@()
foreach($file in $digests.Keys){
 $src=$Pacote
 if($file -ne 'dados.zip'){
   $src=Join-Path $checkpoint $file
   Invoke-WebRequest -UseBasicParsing -Uri "$base/$file" -OutFile $src -TimeoutSec 90
 }
 $expected=$digests[$file]
 if((Get-FileHash -LiteralPath $src -Algorithm SHA256).Hash -ne $expected){throw "SHA-256 divergente em $file"}
 $parts+=[Convert]::ToBase64String([IO.File]::ReadAllBytes((Resolve-Path -LiteralPath $src).Path))
 $remote+='IFS= read -r line; printf %s $line | tr -d \\015 | base64 -d > '+$file+'; test $(sha256sum '+$file+' | cut -c1-64) = '+$expected+'; echo OK '+$file+'; '
}
$remote+="python3 -I host.py $Hash $mode"
$cmd="if test `$(id -u) = 0; then P=; else P='sudo -n'; fi; `$P sh -c '$remote'"
$parts | & ssh.exe -T -p 22022 -o StrictHostKeyChecking=yes -o UpdateHostKeys=no -o ForwardAgent=no -o ClearAllForwardings=yes -o ServerAliveInterval=15 -o ServerAliveCountMax=4 $ssh $cmd | Tee-Object -FilePath $log
$rc=$LASTEXITCODE
if($rc -eq 3){throw 'Backup posterior nao confirmado. Confira o checkpoint, sem repetir a importacao.'}
if($rc -ne 0){throw "Etapa remota interrompida ($rc). Confira o checkpoint antes de prosseguir."}
CheckFinalMenu
Write-Host 'HTTPS externo confirmado. Mantenha vendas suspensas ate a conferencia visual e backup externo.'
