$ErrorActionPreference='Stop'
$id=[guid]::NewGuid().ToString('N')
$dir=Join-Path $env:LOCALAPPDATA "ApolloQA\final-$id"
New-Item -ItemType Directory -Path $dir | Out-Null
$file=Join-Path $dir 'resumo.txt'
function RecordApollo([string]$s) { Add-Content -LiteralPath $file -Value $s -Encoding UTF8; Write-Host $s }
RecordApollo "UTC=$([DateTime]::UtcNow.ToString('o')) correlacao=$id"
try {
  $worker=Get-Process ApolloPrintWorker -ErrorAction Stop | Where-Object Id -eq 11600
  if ($worker.Path) { RecordApollo "Worker11600_SHA256=$((Get-FileHash -LiteralPath $worker.Path).Hash)" }
  else { RecordApollo 'PID anterior indisponivel' }
} catch { RecordApollo 'Hash do worker indisponivel' }
try {
  $tasks=@(Get-ScheduledTask | Where-Object {($_.TaskName -match 'Apollo.*Print' -or $_.Actions.Execute -match 'ApolloPrint') -and $_.State -ne 'Disabled'})
  $startup=@(Get-CimInstance Win32_StartupCommand | Where-Object Command -match 'ApolloPrint')
  RecordApollo "Indicios_autoinicio tarefas=$($tasks.Count) entradas=$($startup.Count)"
} catch { RecordApollo 'Inventario autoinicio incompleto' }
function ProbeApollo($site,$route) {
  $url="https://$site.apollo-pdv.com/$route"
  if ($route -eq 'api/health/ready') { $url+="?qa=$id" }
  $code=& curl.exe -q -s --max-time 12 --proto '=https' -e "https://$site.apollo-pdv.com/qa-$id" -o NUL -w '%{http_code}' $url
  RecordApollo "$site/$route HTTP=$code curl=$LASTEXITCODE"
  if ($code -eq '200' -and $route -eq 'build-integrity.json') {
    try {
      $m=Invoke-RestMethod -Uri $url -TimeoutSec 12 -MaximumRedirection 0
      if ($m.commit -match '^[a-f0-9]{40}$') { RecordApollo "build=$($m.commit)" }
    } catch { RecordApollo 'Manifesto inconclusivo' }
  }
}
try {
  ProbeApollo 'lab' 'api/health/ready'
  foreach ($p in 'login','manifest.webmanifest','sw.js','build-integrity.json','api/print-agents/terminal/status','api/health/ready') { ProbeApollo 'final' $p }
  $dest=Read-Host 'Alias SSH ja confiavel da VPS conforme ~/.ssh/config (Enter se indisponivel)'
  if ($dest -notmatch '^[a-zA-Z0-9][a-zA-Z0-9_.-]{0,127}$') { RecordApollo 'SSH ausente'; return }
  $remote=@'
import subprocess as sp, re, pathlib, hashlib, glob, os, shutil
P=pathlib.Path
host='final.apollo-pdv.com'
tag='__TAG__'
ctl=next((x for x in ['apache2ctl','apachectl','httpd'] if shutil.which(x)),None)
if not ctl: print('apache_indisponivel'); quit()
def run(*args):
    r=sp.run(args,stdout=sp.PIPE,stderr=sp.STDOUT,text=True,timeout=15)
    return r.returncode,r.stdout
print('configtest',run(ctl,'-t')[0])
rc,dump=run(ctl,'-S')
print('dump',rc)
logs=set(glob.glob('/var/log/apache2/*log')+glob.glob('/var/log/httpd/*log'))
matches=0
for line in dump.splitlines():
    if not re.search(r'(?<![\w.-])'+re.escape(host)+r'\s',line) or '443' not in line: continue
    ref=re.search(r'\((/[^()]+):(\d+)\)',line)
    if not ref: continue
    f=P(ref[1])
    data=f.read_bytes()
    print('vhost443_sha256',hashlib.sha256(data).hexdigest())
    block='\n'.join(data.decode(errors='replace').splitlines()[int(ref[2])-1:])
    block=re.split(r'</VirtualHost>',block,flags=re.I)[0]
    matches+=1
    for raw in block.splitlines():
        fields=raw.strip().split()
        if not fields: continue
        k=fields[0].lower().strip('<>')
        if k in ('customlog','errorlog') and len(fields)>1:
            dest=fields[1].strip('"').replace('${APACHE_LOG_DIR}','/var/log/apache2')
            if dest.startswith('/var/log/'): logs.add(dest)
        if k=='require':
            print('require',next((v for v in ['all denied','all granted','local','ip','valid-user','expr','not'] if ' '.join(fields[1:]).lower().startswith(v)),'outro'))
        if k in ('location','locationmatch','directory','requireany','requireall','include','includeoptional','proxypass','proxypassmatch','proxypassreverse','sslengine','sslcertificatefile','sslverifyclient','rewriterule','authmerging','deny','allow'):
            print('diretiva',k)
print('vhosts_diretos',matches)
if matches:
    try:
        rc,out=run('curl','-q','--noproxy','*','--resolve',host+':443:127.0.0.1','-s','--max-time','8','-o','/dev/null','-w','%{http_code}','https://'+host+'/api/health/ready?qa=local'+tag)
        print('local_tls_curl',rc,'http',out if out.isdigit() else 'indisponivel')
    except OSError: print('curl_indisponivel')
seen=0
for item in logs:
    f=P(item)
    if f.is_symlink() or not f.is_file(): continue
    try:
        with f.open('rb') as stream:
            stream.seek(max(0,os.fstat(stream.fileno()).st_size-262144))
            for row in stream.read().decode(errors='replace').splitlines():
                if '/api/health/ready?qa='+tag not in row and host+'/qa-'+tag not in row: continue
                seen+=1
                code=re.search(r'HTTP/[0-9.]+"\s+(\d{3})',row)
                print('log_qa',code[1] if code else 'sem_status',','.join(re.findall(r'AH[0-9]{5}',row)))
    except OSError: pass
print('linhas_correlacionadas',seen)
'@
  $remote=$remote.Replace('__TAG__',$id)
  $lines=$remote | & ssh.exe -T -o BatchMode=yes -o StrictHostKeyChecking=yes -o UpdateHostKeys=no -o ForwardAgent=no -o ClearAllForwardings=yes -o ConnectTimeout=10 $dest 'if test $(id -u) = 0; then python3 -; elif sudo -n -l python3 - >/dev/null 2>&1; then sudo -n python3 -; else python3 -; fi' 2>$null
  $rc=$LASTEXITCODE
  foreach ($line in $lines) { if ($line -match '^(configtest|dump|apache_indisponivel|vhost443_sha256|require|diretiva|vhosts_diretos|local_tls_curl|curl_indisponivel|log_qa|linhas_correlacionadas)[ a-zA-Z0-9_,]*$') { RecordApollo $line } }
  RecordApollo "SSH_exit=$rc"
} catch { RecordApollo 'Coleta parcial. Verifique SSH autorizado e ferramentas locais.' }
finally {
  (Get-FileHash -LiteralPath $file).Hash | Set-Content (Join-Path $dir 'resumo.sha256') -Encoding ASCII
  Write-Host "Checkpoint local em $dir"
}
