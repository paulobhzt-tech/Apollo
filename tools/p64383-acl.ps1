param([string]$OldIP,[string]$NewIP)
$ErrorActionPreference='Stop'
foreach($ip in @($OldIP,$NewIP)){
 if($ip -notmatch '^\d{1,3}(\.\d{1,3}){3}$' -or ([ipaddress]$ip).ToString() -ne $ip){throw 'IPv4 invalido'}
}
$target=Read-Host 'Alias SSH validado ou usuario@host da VPS (porta 22022)'
if($target -notmatch '^(?:[a-zA-Z0-9_][a-zA-Z0-9_.-]*@)?[a-zA-Z0-9][a-zA-Z0-9_.-]*$'){throw 'Destino invalido'}
$id=[guid]::NewGuid().ToString('N')
$dir="/var/backups/apollo-final-$id"
$local=Join-Path $env:LOCALAPPDATA "ApolloQA\acl-$id"
New-Item -ItemType Directory -Path $local | Out-Null
$report=Join-Path $local 'resumo.txt'
function ReportAcl($msg){Write-Host $msg; Add-Content -LiteralPath $report -Value $msg -Encoding UTF8}
ReportAcl "Checkpoint $dir UTC=$([datetime]::UtcNow.ToString('o'))"
$source=@'
import os,sys,subprocess as sp,hashlib,re,fcntl,tempfile,json,ipaddress,time
from pathlib import Path
os.umask(0o077)
d=Path(__file__).resolve().parent
f=Path('/etc/httpd/conf.d/zz-apollo-p64383-final-https.conf')
host='final.apollo-pdv.com'
old,new='__OLD__','__NEW__'
unit=d.name
b=d/'original'
c=d/'proposta'
ok=d/'confirmado'
def check(condition,msg):
    if not condition: raise RuntimeError(msg)
def run(*args):
    return sp.check_output(args,stderr=sp.STDOUT,timeout=20)
def log(msg):
    with (d/'eventos').open('a') as fp: print(int(time.time()),msg,file=fp)
    print(msg,flush=True)
def digest(p): return hashlib.sha256(p.read_bytes()).hexdigest()
def ready():
    body=run('curl','-q','--noproxy','*','--resolve',host+':443:127.0.0.1','-sS','--max-time','10','-w','\n%{http_code}','https://'+host+'/api/health/ready')
    raw,code=body.rsplit(b'\n',1)
    j=json.loads(raw.decode())
    check(code==b'200' and j['status']=='ready' and j['components']['database']=='reachable' and j['components']['indexes']=='healthy','HTTPS interno falhou')
    log('HTTPS interno 200 ready database reachable indexes healthy')
def plan(raw):
    s=raw.decode()
    check(len(re.findall(r'(?im)^\s*<VirtualHost\s+',s))==1,'VirtualHost ambiguo')
    v=re.search(r'(?ims)^[ \t]*<VirtualHost\s+[^>]*:443\s*>(.*?)</VirtualHost>',s)
    check(v and re.search(r'(?im)^[ \t]*ServerName[ \t]+final\.apollo-pdv\.com(?::443)?[ \t]*$',v[1]),'Host divergente')
    check(not re.search(r'(?im)^[ \t]*ServerAlias\b',v[1]),'Alias compartilhado')
    hits=[m for m in re.finditer(r'(?im)^[ \t]*Require[ \t]+ip[ \t]+([^\r\n]+)',v[1]) if old in m[1].split() or old+'/32' in m[1].split()]
    check(len(hits)==1,'Require ip ausente ou ambiguo')
    m=hits[0]
    entries=m[1].split()
    for token in entries: ipaddress.ip_network(token,strict=False)
    if new in entries or new+'/32' in entries: return raw
    i=v.start(1)+m.end(1)
    return (s[:i]+' '+new+s[i:]).encode()
def swap(src,expected):
    with tempfile.TemporaryDirectory(dir=str(f.parent),prefix='.apollo-') as tmp:
        stage=Path(tmp)/'stage'
        run('cp','-a',str(src),str(stage))
        check(digest(stage)==digest(src) and not f.is_symlink() and digest(f)==digest(expected),'Alteracao concorrente')
        os.replace(str(stage),str(f))
def reload():
    run('httpd','-t')
    run('apachectl','-k','graceful')
    time.sleep(2)
    run('systemctl','is-active','httpd')
    ready()
def undo():
    if ok.exists():
        log('ACL CONFIRMADA')
        return
    if (d/'restaurado').exists() or not (d/'armado').exists(): return
    check(digest(b)==(d/'sha256').read_text(),'Backup divergente')
    if digest(f)!=digest(b): swap(b,c)
    reload()
    (d/'restaurado').touch()
    log('ROLLBACK CONFIRMADO')
def main(mode):
    check(not f.is_symlink() and f.is_file() and f.stat().st_nlink==1,'Arquivo inesperado')
    if mode=='undo': return undo()
    if mode=='ack':
        check(not (d/'restaurado').exists() and digest(f)==digest(c),'Mudanca nao esta ativa')
        ready()
        ok.touch()
        log('ACL CONFIRMADA')
        return
    check(mode=='apply' and not b.exists(),'Modo invalido')
    run('systemctl','is-active','httpd')
    run('httpd','-t')
    ready()
    raw=f.read_bytes()
    data=plan(raw)
    run('cp','-a',str(f),str(b))
    check(b.read_bytes()==raw,'Backup divergente')
    (d/'sha256').write_text(digest(b))
    log('Backup SHA256 '+digest(b))
    run('cp','-a',str(b),str(c))
    c.write_bytes(data)
    if data==raw:
        check(digest(f)==digest(b),'Arquivo divergente')
        ok.touch()
        log('IP JA PRESENTE')
        return
    run('systemd-run','--unit='+unit,'--on-active=240s',sys.executable,str(Path(__file__).resolve()),'undo')
    run('systemctl','is-active',unit+'.timer')
    (d/'armado').touch()
    try:
        swap(c,b)
        reload()
        log('AGUARDANDO VALIDACAO EXTERNA')
    except BaseException:
        undo()
        raise
lock=open('/run/apollo-final-acl.lock','a')
fcntl.flock(lock,fcntl.LOCK_EX)
try: main(sys.argv[1])
except Exception as e:
    log('FALHA '+(str(e) if type(e)==RuntimeError else type(e).__name__))
    sys.exit(1)
'@
$source=$source.Replace('__OLD__',$OldIP).Replace('__NEW__',$NewIP)
function InvokeAclRemote($mode){
 $cmd="python3 $dir/acl.py $mode"
 if($mode -eq 'apply'){
   $encoded=[Convert]::ToBase64String([Text.Encoding]::ASCII.GetBytes($source))
   $cmd="umask 077 && mkdir -p /var/backups && mkdir -m 700 $dir && echo $encoded | base64 -d > $dir/acl.py && $cmd"
 }
 $remote="if test `$(id -u) = 0; then sh -c '$cmd'; else sudo -n sh -c '$cmd'; fi"
 $out=& ssh.exe -T -p 22022 -o StrictHostKeyChecking=yes -o UpdateHostKeys=no -o ForwardAgent=no -o ClearAllForwardings=yes -o ConnectTimeout=12 -o ServerAliveInterval=10 -o ServerAliveCountMax=2 $target $remote
 $rc=$LASTEXITCODE
 foreach($line in $out){if($line -match '^(HTTPS interno|Backup SHA256|ACL CONFIRMADA|IP JA PRESENTE|ROLLBACK CONFIRMADO|AGUARDANDO VALIDACAO|FALHA )'){ReportAcl $line}}
 if($mode -eq 'apply' -and -not ($out -match '^(AGUARDANDO VALIDACAO EXTERNA|IP JA PRESENTE)$')){throw 'Aplicacao sem confirmacao'}
 if($mode -eq 'ack' -and -not ($out -match '^ACL CONFIRMADA$')){throw 'Confirmacao ausente'}
 if($rc -ne 0){throw "SSH/etapa $mode falhou ($rc)"}
}
$origin='https://final.apollo-pdv.com'
function TestAclReady {
 $body=Join-Path $local 'ready.json'
 $code=& curl.exe -q -4 --noproxy '*' -sS --max-time 12 -H 'Cache-Control: no-cache' -o $body -w '%{http_code}' "$origin/api/health/ready?qa=$id"
 if($LASTEXITCODE -ne 0 -or $code -ne '200'){throw "HTTPS externo HTTP $code"}
 $j=Get-Content -Raw -LiteralPath $body | ConvertFrom-Json
 if($j.status -ne 'ready' -or $j.components.database -ne 'reachable' -or $j.components.indexes -ne 'healthy'){throw 'Prontidao externa invalida'}
 ReportAcl 'HTTPS externo 200 ready database reachable indexes healthy'
}
try {
 InvokeAclRemote apply
 try { TestAclReady } catch { Start-Sleep 3; TestAclReady }
 InvokeAclRemote ack
} catch {
 $why=$_.Exception.Message
 try { InvokeAclRemote undo } catch { ReportAcl 'Retorno remoto sem confirmacao. Verificar timer e eventos na VPS.' }
 throw $why
}
foreach($path in 'login','manifest.webmanifest','sw.js','build-integrity.json','api/print-agents/terminal/status'){
 $code=& curl.exe -q -4 --noproxy '*' -sS --max-time 10 -o NUL -w '%{http_code}' "$origin/$path"
 ReportAcl "$path HTTP $code"
}
try {
 $m=Invoke-RestMethod -Uri "$origin/build-integrity.json" -MaximumRedirection 0 -TimeoutSec 10
 if($m.commit -match '^[a-f0-9]{40}$'){ReportAcl "Build $($m.commit)"; if($m.commit -ne '96b41ee8acfc375abadafba946e6bb1e3b60b71a'){ReportAcl 'ATENCAO build diferente da candidata'}}
} catch {ReportAcl 'Build inconclusivo'}
Write-Host "Resumo em $report"
