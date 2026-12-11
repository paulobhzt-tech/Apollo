import sys,os,subprocess as sp,hashlib,re,json,fcntl,shutil,time,uuid,zipfile,io
from pathlib import Path
os.umask(0o077)
def require(ok,msg):
    if not ok:raise RuntimeError(msg)
def sha(data):return hashlib.sha256(data).hexdigest()
def run(*args,**kw):
    r=sp.run(args,stdout=sp.PIPE,stderr=sp.PIPE,timeout=600,**kw)
    if r.returncode:
        if args[0]=='docker':
            err=r.stderr.decode(errors='ignore').splitlines()
            if err and re.fullmatch(r'ValueError: [a-z A-Z]{2,60}',err[-1]):print(err[-1],flush=True)
        raise RuntimeError('etapa falhou: '+args[0]+' '+str(r.returncode))
    return r.stdout
def log(s):
    print(s,flush=True)
    with (root/'events').open('a') as f:print(int(time.time()),s,file=f)
def https(path):
    return json.loads(run('curl','-q','-fsS','--max-time','15','--noproxy','*','--resolve',host+':443:127.0.0.1','https://'+host+'/'+path))
def ready():
    j=https('api/health/ready')
    require(j.get('status')=='ready' and j['components']['database']=='reachable' and j['components']['indexes']=='healthy','ready')
    require(https('build-integrity.json')['commit']==expected,'SHA incorreto')
def env(x):
    return dict(s.split('=',1) for s in x['Config']['Env'] if '=' in s)
def main():
    global root
    lock=open('/run/apollo-catalogo-final.lock','a')
    fcntl.flock(lock,fcntl.LOCK_EX|fcntl.LOCK_NB)
    root.mkdir(mode=0o700,parents=True,exist_ok=False)
    log('Checkpoint '+str(root))
    ready()
    files=Path(__file__).resolve().parent
    menu=(files/'dados.zip').read_bytes()
    require(sha(menu)==package_hash,'pacote')
    with zipfile.ZipFile(io.BytesIO(menu)) as z:
        require(z.namelist()==['catalogo.json','detalhes.json'] and
                sum(i.file_size for i in z.infolist())<=24576000 and
                all(not i.flag_bits & 1 for i in z.infolist()) and z.testzip() is None,'ZIP de dados invalido')
    script=(files/'engine.py').read_text(encoding='utf-8')
    seed=json.loads((files/'demo.json').read_bytes())
    v=Path('/etc/httpd/conf.d/zz-apollo-p64383-final-https.conf').read_text()
    require(re.search(r'(?im)^\s*ServerName\s+final\.apollo-pdv\.com\s*$',v),'vhost')
    ports=set(re.findall(r'(?im)^\s*ProxyPass(?:Match)?\s+[^\n]*?https?://(?:localhost|127\.0\.0\.1):(\d+)',v))
    require(len(ports)==1,'proxy ambiguo')
    ids=run('docker','ps','-q','--no-trunc').decode().split()
    containers=json.loads(run('docker','inspect',*ids))
    apps=[c for c in containers if any(p['HostPort'] in ports and p['HostIp']=='127.0.0.1' for mappings in c['NetworkSettings']['Ports'].values() for p in mappings or [])]
    require(len(apps)==1,'app ambiguo')
    app=apps[0]
    require(env(app).get('APP_URL','').rstrip('/')=='https://'+host,'APP_URL divergente')
    nets=app['NetworkSettings']['Networks']
    require(len(nets)==1,'rede compartilhada')
    net=next(iter(nets))
    peers=[c for c in containers if net in c['NetworkSettings']['Networks'] and c!=app]
    require(len(peers)==1 and 'mongo' in peers[0]['Config']['Image'].lower(),'mongo nao exclusivo')
    mongo=peers[0]
    require(len(mongo['NetworkSettings']['Networks'])==1 and not any(mongo['NetworkSettings']['Ports'].values()),'mongo exposto')
    paths={m['Source'] for m in mongo['Mounts'] if m['Destination']=='/data/db'}
    require(paths and not any(m['Source'] in paths for c in containers if c!=mongo for m in c['Mounts']),'volume nao exclusivo')
    peer=mongo['NetworkSettings']['Networks'][net]['IPAddress']
    log('Build '+expected+' DB '+env(app)['DB_NAME'] if re.fullmatch(r'apollo_[a-z0-9_]+',env(app)['DB_NAME']) else 'DB inesperada')
    log('Pacote '+sha(menu))
    require(re.fullmatch(r'apollo_[a-z0-9_]*(lab|final|homolog)[a-z0-9_]*',env(app)['DB_NAME']) and 'prod' not in env(app)['DB_NAME'],'nome da base nao comprova isolamento')
    def job(mode,base=None,backup=None,container=None):
        call=script+'\ninvoke('+','.join(repr(x) for x in (mode,expected,seed,base,peer))+')'
        flag='MENU_HASH='+sha(menu)
        if mode=='test':
            cmd=['docker','run','--rm','-i','--network','container:'+container,'--read-only','--cap-drop=ALL','--security-opt=no-new-privileges','-e',flag,'--entrypoint','python',app['Image']]
            inp=str(len(backup)).encode()+b'\n'+backup+menu
        else:
            cmd=['docker','exec','-i','-e',flag,app['Id'],'python'];inp=menu if mode!='backup' else b''
        res=run(*cmd,'-c',call,input=inp)
        return res if mode=='backup' else json.loads(res)
    require(shutil.disk_usage(str(root)).free>2*1024**3,'espaco')
    if action=='apply':
        state=job('monitor')
        log('Monitor externo '+json.dumps(state))
        require(state['monitor']=='verified','historico de backup nao confirmado')
    archive=job('backup')
    path=root/'antes.zip'
    with path.open('xb') as f:
        f.write(archive);f.flush();os.fsync(f.fileno())
    require(archive and sha(path.read_bytes())==sha(archive),'integridade')
    (root/'SHA256SUMS').write_text(sha(archive)+'  antes.zip\n')
    log('Backup verificado '+sha(archive))
    tmp=run('docker','run','--network','none','--rm','-d','--memory=1g','--tmpfs','/data/db:rw,size=1g','--tmpfs','/data/configdb:rw,size=64m',mongo['Image'],'mongod','--bind_ip','127.0.0.1','--wiredTigerCacheSizeGB','0.25',*(['--replSet','private'] if action=='apply' else [])).decode().strip()
    try:
        if action=='apply':trial=job('test',backup=path.read_bytes(),container=tmp)
        else:
            call=script+"\nrestore(MongoClient('mongodb://127.0.0.1:27017/?directConnection=true&readPreference=secondaryPreferred').apollo_private_restore,sys.stdin.buffer.read())"
            run('docker','run','--rm','-i','--network','container:'+tmp,'--entrypoint','python',app['Image'],'-c',call,input=archive)
    finally:
        run('docker','stop',tmp)
    log('Restauracao isolada OK')
    ready()
    if action=='undo':
        log(str(job('undo')));return
    log('Simulacao '+json.dumps(trial))
    require(all(trial.get('auto_print',{}).values()),'impressao automatica desativada no destino')
    if trial.get('replay'):
        require(job('apply',trial['before']).get('replay'),'replay');log('Lote ja aplicado');return
    try:
        started=time.time()
        result=job('apply',trial['before'])
        require(all(result[k]==trial[k] for k in ('created','categories','updated','demo')),'simulacao divergiu')
        ready()
        log('Aplicacao '+json.dumps(result))
    except Exception:
        log('Falha na aplicacao. Tentando retorno condicionado ao estado do lote.')
        log(str(job('undo')))
        raise
    for _ in range(61):
        try:
            state=job('monitor')
            if state.get('latest',0)>started:
                log('Novo backup verificado pelo monitor '+json.dumps(state));return
        except Exception:pass
        time.sleep(15)
    log('PENDENTE backup posterior nao comprovado. Vendas suspensas.')
    sys.exit(3)
if __name__=='__main__':
    expected='96b41ee8acfc375abadafba946e6bb1e3b60b71a'
    host='final.apollo-pdv.com'
    package_hash,action=sys.argv[1:]
    require(action in ('apply','undo') and re.fullmatch('[a-f0-9]{64}',package_hash),'modo')
    root=Path('/var/backups/apollo-menu-'+uuid.uuid4().hex)
    main()
