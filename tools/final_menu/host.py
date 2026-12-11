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
VHOST=Path('/etc/httpd/conf.d/zz-apollo-p64383-final-https.conf')
def previous_checkpoint(path):
    require(path.is_dir() and not path.is_symlink(),'checkpoint anterior ausente')
    entries=list(path.iterdir())
    require(len(entries)==1 and entries[0].name=='events' and not entries[0].is_symlink()
            and entries[0].is_file() and entries[0].stat().st_size<1024,'checkpoint anterior inesperado')
    require(re.fullmatch(r'[0-9]+ Checkpoint '+re.escape(str(path))+r'\n?',entries[0].read_text()),
            'checkpoint anterior avancou')
    return sha(entries[0].read_bytes())

def proxy_port(text,dump):
    lines=[s.strip() for s in text.splitlines() if s.strip() and not s.lstrip().startswith('#')]
    text='\n'.join(lines)
    blocks=re.findall(r'(?ims)^<VirtualHost\s+[^>]*:443\s*>(.*?)^</VirtualHost>',text)
    require(len(blocks)==1 and len(re.findall(r'(?im)<VirtualHost\s',text))==1,'vhost ambiguo')
    block=blocks[0]
    require(re.findall(r'(?im)^ServerName[ \t]+(\S+)',block) in ([host],[host+':443'])
            and not re.search(r'(?im)^(ServerAlias|Include|IncludeOptional)\s',block),'vhost divergente')
    active=[s for s in dump.splitlines() if re.search(r'(?<![\w.-])'+re.escape(host)+r'\s',s) and re.search(r'\b443\b',s)]
    require(active and all('('+str(VHOST)+':' in s for s in active),'vhost 443 nao confirmado')
    routes=re.findall(r'(?im)^ProxyPass(?:Match)?[ \t]+(.+)$',block)
    ports=[]
    for route in routes:
        if route.rstrip().endswith('!'):continue
        destinations=re.findall(r'(?i)http://(?:localhost|127\.0\.0\.1):(\d+)(?=/|\s|["\']|$)',route)
        require(len(destinations)==1,'proxy nao local ou indireto')
        ports.extend(destinations)
    require(len(set(ports))==1,'proxy ambiguo')
    return ports[0]

def topology(app,mongo,network,port,mounts):
    import ipaddress
    require(app['Name']=='/p64383-final-app' and app['State']['Running'] and mongo['State']['Running'],'container inesperado')
    cfg=env(app)
    if cfg.get('APP_URL'):
        require(cfg['APP_URL'] in ('https://'+host,'https://'+host+'/'),'APP_URL divergente')
    for key in ('APOLLO_HOMOLOGATION_SHA','APOLLO_SOURCE_COMMIT'):
        require(not cfg.get(key) or cfg[key]==expected,'SHA declarado divergente')
    require(cfg.get('SERVE_FRONTEND_DIR','/app/web')=='/app/web','diretorio web divergente')
    name=cfg.get('DB_NAME','')
    require(re.fullmatch(r'apollo_[a-z0-9_]+',name) and 'prod' not in name
            and set(name.split('_')) & {'lab','final','homolog','homologacao'},'base sem marcador de isolamento')
    bindings=[(k,p) for k,entries in app['NetworkSettings']['Ports'].items() for p in entries or []]
    require(bindings==[(cfg.get('PORT','10000')+'/tcp',{'HostIp':'127.0.0.1','HostPort':port})],'vinculo de porta divergente')
    require(network['Driver']=='bridge' and network['Name']!='bridge' and
            set(network['Containers'])=={app['Id'],mongo['Id']} and app['Id']!=mongo['Id'],'rede nao exclusiva')
    for x in (app,mongo):
        nets=x['NetworkSettings']['Networks']
        require(list(nets)==[network['Name']] and nets[network['Name']]['NetworkID']==network['Id'],'rede divergente')
        address=nets[network['Name']]['IPAddress']
        require(ipaddress.ip_address(address).is_private and not ipaddress.ip_address(address).is_loopback and
                network['Containers'][x['Id']]['IPv4Address'].split('/')[0]==address,'IP divergente')
    require(not any(mongo['NetworkSettings']['Ports'].values()),'mongo exposto')
    require('mongo' in mongo['Config']['Image'].lower() or any(
        os.path.basename(x)=='mongod' for x in mongo['Config'].get('Cmd') or []),'imagem Mongo desconhecida')
    paths=[m['Source'] for m in mongo['Mounts'] if m['Destination']=='/data/db']
    require(len(paths)==1 and paths[0].startswith('/') and paths[0]!='/','volume Mongo ausente')
    for ident,attached in mounts:
        if ident==mongo['Id']:continue
        for m in attached or []:
            src=m.get('Source','')
            if src.startswith('/'):
                require(os.path.commonpath([paths[0],src]) not in (paths[0],src),'volume compartilhado')
    return address

def identify():
    dump=sp.run(['httpd','-S'],stdout=sp.PIPE,stderr=sp.STDOUT,timeout=20,check=True).stdout.decode()
    port=proxy_port(VHOST.read_text(),dump)
    app=json.loads(run('docker','inspect','--type','container','p64383-final-app'))[0]
    nets=app['NetworkSettings']['Networks']
    require(len(nets)==1,'multiplas redes no app')
    network=json.loads(run('docker','network','inspect',next(iter(nets.values()))['NetworkID']))[0]
    peers=set(network['Containers'])-{app['Id']}
    require(len(peers)==1,'pares da rede divergentes')
    mongo=json.loads(run('docker','inspect','--type','container',peers.pop()))[0]
    ids=run('docker','ps','-aq','--no-trunc').decode().split()
    require(app['Id'] in ids and mongo['Id'] in ids,'containers mudaram')
    mounts=[json.loads(line) for line in run('docker','inspect','--type','container','--format',
        '[{{json .Id}},{{json .Mounts}}]',*ids).splitlines()]
    peer=topology(app,mongo,network,port,mounts)
    direct=json.loads(run('curl','-q','-fsS','--max-time','10','--noproxy','*','-H','Host: '+host,
                          'http://127.0.0.1:'+port+'/build-integrity.json'))
    disk=json.loads(run('docker','exec',app['Id'],'cat','/app/web/build-integrity.json'))
    require(direct==disk==https('build-integrity.json') and disk.get('commit')==expected and disk.get('files'),
            'manifestos HTTPS proxy e disco divergentes')
    identity=(app['Id'],app['Image'],mongo['Id'],mongo['Image'],network['Id'],peer,port,sha(VHOST.read_bytes()))
    return app,mongo,peer,identity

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
    old=Path('/var/backups/apollo-menu-'+previous)
    log('Checkpoint anterior somente inicializacao '+previous_checkpoint(old))
    app,mongo,peer,identity=identify()
    log('Final confirmado por vhost 443, porta local, rede, volume e manifestos '+expected)
    log('APP_URL '+('confere' if env(app).get('APP_URL') else 'ausente')+' DB '+env(app)['DB_NAME'])
    log('Pacote '+sha(menu))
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
    audit=job('audit')
    log('Estado anterior '+json.dumps(audit))
    if action=='apply' and audit['state']=='applied':
        log('Lote ja aplicado e conferido. Sem nova escrita.');return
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
    require(identify()[3]==identity,'destino mudou durante o ensaio')
    if action=='undo':
        log(str(job('undo')));return
    log('Simulacao '+json.dumps(trial))
    require(trial.get('replay') or trial.get('auto_print')=={'cozinha':True,'bar':True},'impressao automatica desativada no destino')
    require(not trial.get('replay'),'lote alterado durante o ensaio')
    require(job('monitor')['monitor']=='verified','backup deixou de ser valido')
    try:
        started=time.time()
        result=job('apply',trial['before'])
        require(all(result[k]==trial[k] for k in ('created','categories','updated','demo')),'simulacao divergiu')
        ready()
        log('Aplicacao '+json.dumps(result))
    except Exception:
        log('Falha na aplicacao. Tentando retorno condicionado ao estado do lote.')
        require(identify()[3]==identity,'destino alterado. Verificar checkpoint antes do retorno')
        if job('audit')['state']=='applied':
            log(str(job('undo')))
        else:
            log('Sem lote confirmado para reverter')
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
    package_hash,action,previous=sys.argv[1:]
    require(re.fullmatch("[a-f0-9]{32}",previous),"checkpoint invalido")
    require(action in ('apply','undo') and re.fullmatch('[a-f0-9]{64}',package_hash),'modo')
    root=Path('/var/backups/apollo-menu-'+uuid.uuid4().hex)
    main()
