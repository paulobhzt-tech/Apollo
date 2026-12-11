param([Parameter(Mandatory=$true)][string]$Pacote,[Parameter(Mandatory=$true)][string]$Hash,[Parameter(Mandatory=$true)][ValidatePattern('^[a-f0-9]{32}$')][string]$Anterior,[switch]$Reverter)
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
$base='https://raw.githubusercontent.com/paulobhzt-tech/Apollo/2ff30c61f015cf2f06ee61e8c3176ee5425f273b/tools/final_menu'
$digests=[ordered]@{
 'host.py'='aa904515d5a2e2da40e31371d700ddd042c3930b2737a16a5fb17a664e52d759'
 'engine.py'='397dc02d62c26a13283c344c914a0511fb2b4c62b638bcd80e61d8c7c727737c'
 'demo.json'='7567992e3d7b02add3823102ae7d680ab02e4d9e973c493eb94d88a52842718a'
 'dados.zip'=$Hash
}
$local=@{}
foreach($file in $digests.Keys){
 $src=$Pacote
 if($file -ne 'dados.zip'){
   $src=Join-Path $checkpoint $file
   Invoke-WebRequest -UseBasicParsing -Uri "$base/$file" -OutFile $src -TimeoutSec 90
 }
 if((Get-FileHash -LiteralPath $src -Algorithm SHA256).Hash -ne $digests[$file]){throw "SHA-256 divergente em $file"}
 $local[$file]=(Resolve-Path -LiteralPath $src).Path
}
foreach($cached in @($true,$false)){
 $parts=@()
 $remote='set -eu; umask 077; folder=$(mktemp -d /var/tmp/apollo-menu.XXXXXXXXXX); cd $folder; '
 if($cached){
   $remote+='for src in /var/tmp/apollo-menu.??????????; do test -d $src && test ! -L $src && test $(stat -c %u:%a $src) = 0:700 || continue; '
   foreach($file in 'dados.zip','demo.json'){
     $remote+='test -f $src/'+$file+' && test ! -L $src/'+$file+' && test $(sha256sum $src/'+$file+' | cut -c1-64) = '+$digests[$file]+' || continue; '
   }
   $remote+='cp $src/dados.zip $src/demo.json .; break; done; test -f dados.zip || exit 42; echo CACHE_OK; '
 }
 foreach($file in $digests.Keys){
    if(!$cached -or $file -in @('host.py','engine.py')){
       $parts+=[Convert]::ToBase64String([IO.File]::ReadAllBytes($local[$file]))
       $remote+='IFS= read -r line; printf %s $line | tr -d \\015 | base64 -d > '+$file+'; '
    }
    $remote+='test $(sha256sum '+$file+' | cut -c1-64) = '+$digests[$file]+'; echo OK '+$file+'; '
 }
 $remote+="python3 -I host.py $Hash $mode $Anterior"
 $cmd="if test `$(id -u) = 0; then P=; else P='sudo -n'; fi; `$P sh -c '$remote'"
 $parts | & ssh.exe -T -p 22022 -o StrictHostKeyChecking=yes -o UpdateHostKeys=no -o ForwardAgent=no -o ClearAllForwardings=yes -o ServerAliveInterval=15 -o ServerAliveCountMax=4 $ssh $cmd | Tee-Object -FilePath $log
 $rc=$LASTEXITCODE
 if($cached -and $rc -eq 42){
    Write-Host 'Cache ausente ou divergente. Transferindo a copia local ja validada.'
    continue
 }
 if($rc -eq 3){throw 'Backup posterior nao confirmado. Confira o checkpoint, sem repetir a importacao.'}
 if($rc -ne 0){throw "Etapa remota interrompida ($rc). Confira o checkpoint antes de prosseguir."}
 break
}
CheckFinalMenu
Write-Host 'HTTPS externo confirmado. Mantenha vendas suspensas ate a conferencia visual e backup externo.'
