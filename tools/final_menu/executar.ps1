param(
    [string]$Hash = '63cad7a62d48ca7490bb550eb120a648784d654df14705eeda5facd30753c97e',
    [string]$SshTarget = 'root@143.95.184.142',
    [switch]$SomenteValidar,
    [switch]$Reverter
)
$ErrorActionPreference = 'Stop'
if ($Reverter -and $SomenteValidar) { throw 'Escolha um unico modo.' }
if (!$Hash) { $Hash = Read-Host 'SHA-256 do cardapio aprovado ja em cache na VPS' }
$Hash = $Hash.Trim().ToLowerInvariant()
if ($Hash -notmatch '^[0-9a-f]{64}$') { throw 'SHA-256 invalido.' }
if (!$SshTarget) { $SshTarget = Read-Host 'Alias SSH validado ou usuario@host da VPS' }
if ($SshTarget -notmatch '^(?:[a-zA-Z0-9_][a-zA-Z0-9_.-]*@)?[a-zA-Z0-9][a-zA-Z0-9_.-]*$') { throw 'Destino SSH invalido.' }
$mode = if ($Reverter) { 'undo' } elseif ($SomenteValidar) { 'preflight' } else { 'apply' }
Write-Host 'KDS: 154 itens sem impressao podem aparecer na cozinha. Janela exclusiva: mantenha vendas suspensas e nao inicie o MongoDB historico durante esta execucao.'
$site = 'https://final.apollo-pdv.com'
function Test-FinalHttps {
    try {
        $health = Invoke-RestMethod "$site/api/health/ready" -MaximumRedirection 0 -TimeoutSec 15
        if ($health.status -ne 'ready' -or $health.components.database -ne 'reachable' -or $health.components.indexes -ne 'healthy') {
            'Prontidao externa divergente.'
        }
    } catch { 'Prontidao externa HTTPS nao confirmada.' }
    try {
        $build = Invoke-RestMethod "$site/build-integrity.json" -MaximumRedirection 0 -TimeoutSec 15
        if ($build.commit -ne '96b41ee8acfc375abadafba946e6bb1e3b60b71a') { 'SHA externo divergente.' }
    } catch { 'Manifesto externo HTTPS nao confirmado.' }
}
$externalIssues = @(Test-FinalHttps)
if ($externalIssues) {
    $externalIssues | ForEach-Object { Write-Warning $_ }
    $mode = 'preflight'
}
$digests = [ordered]@{
    'host.py' = 'df72c707b6d887656e92cbee96ad2731b2118c6a9992fb585f208f139b97a082'
    'engine.py' = 'dc8d261d1b0f69be26d188f2b3d903e44cc5af7d540004a342018055a03c80f0'
    'demo.json' = '7567992e3d7b02add3823102ae7d680ab02e4d9e973c493eb94d88a52842718a'
    'dados.zip' = $Hash
}
$payload = foreach ($name in 'host.py','engine.py') {
    $file = Join-Path $PSScriptRoot $name
    $bytes = [IO.File]::ReadAllBytes($file)
    if ((Get-FileHash -InputStream ([IO.MemoryStream]::new($bytes)) -Algorithm SHA256).Hash -ine $digests[$name]) {
        throw "SHA-256 incorreto em $name."
    }
    [Convert]::ToBase64String($bytes)
}
$remote = 'set -eu; umask 077; cache=; '
$remote += 'for src in /var/tmp/apollo-menu.??????????; do test -d "$src" && test ! -L "$src" && test "$(stat -c %u:%a "$src")" = 0:700 || continue; '
foreach ($name in 'dados.zip','demo.json') {
    $remote += 'test -f "$src/'+$name+'" && test ! -L "$src/'+$name+'" && test "$(sha256sum "$src/'+$name+'" | cut -c1-64)" = '+$digests[$name]+' || continue; '
}
$remote += 'cache="$src"; break; done; test -n "$cache" || exit 42; '
$remote += 'folder=$(mktemp -d /var/tmp/apollo-menu.XXXXXXXXXX); cd "$folder"; trap ''rm -f -- ./host.py ./engine.py ./dados.zip ./demo.json; cd /; rmdir -- "$folder"'' EXIT; cp -- "$cache/dados.zip" "$cache/demo.json" .; echo CACHE_OK; '
foreach ($name in 'host.py','engine.py') {
    $remote += 'IFS= read -r line; printf %s "$line" | tr -d \\015 | base64 -d > '+$name+'; '
}
foreach ($name in $digests.Keys) {
    $remote += 'test "$(sha256sum '+$name+' | cut -c1-64)" = '+$digests[$name]+'; '
}
$remote += '/usr/bin/python3 -I "$folder/host.py" '+$Hash+' '+$mode
# Keep native Windows argument parsing away from nested shell quoting.
$encoded = [Convert]::ToBase64String([Text.Encoding]::ASCII.GetBytes($remote))
$cmd = 'test $(id -u) = 0 || exit 41; /usr/bin/python3 -I -c ''import base64,os,sys; os.execl(*sys.argv[1:4],base64.b64decode(sys.argv[4]))'' /bin/sh sh -c '+$encoded
$log = Join-Path $PSScriptRoot ("evidencia-{0:yyyyMMdd-HHmmss-fff}.txt" -f (Get-Date))
$ssh = (Get-Command ssh.exe -CommandType Application -ErrorAction Stop | Select-Object -First 1).Source
$payload | & $ssh -T -p 22022 -o BatchMode=yes -o StrictHostKeyChecking=yes -o UpdateHostKeys=no -o ForwardAgent=no -o ClearAllForwardings=yes -o ServerAliveInterval=15 -o ServerAliveCountMax=4 $SshTarget $cmd | Tee-Object -FilePath $log
$rc = $LASTEXITCODE
Write-Host "Evidencia local: $log"
if ($rc -eq 42) { throw 'Cache validado nao encontrado na VPS. Nenhum cardapio foi transferido.' }
if ($rc -eq 3) { throw 'Backup posterior nao comprovado. Preserve o checkpoint e mantenha vendas suspensas.' }
if ($rc -ne 0) { throw "Execucao interrompida ($rc). Consulte a evidencia." }
if ($externalIssues) { throw 'HTTPS externo nao confirmado. A etapa remota foi somente leitura.' }
if ($mode -ne 'apply') { return }
if (@(Test-FinalHttps).Count) { throw 'HTTPS externo pendente apos a execucao. Consulte o checkpoint.' }
Write-Host 'Persistencia e backup posterior confirmados. Mantenha vendas suspensas para a conferencia comercial.'
