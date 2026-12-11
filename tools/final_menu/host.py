import sys,os,subprocess as sp,hashlib,re,json,shutil,time,uuid,zipfile,io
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
NETWORKS={'p64383-final-net': ('192.168.64.0/20', True),
          'p64383-final-web': ('192.168.80.0/20', False)}
CHECKPOINTS=('c48151eaa03849919eec28e4f3ba01f5','69ab791fe2924fdf910e6c6391ef8f7b')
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
    require(not re.search(r'(?im)^(?:BalancerMember\s|SetHandler\s+["\']?proxy:|RewriteRule\s+.*\[[^\]]*\bP\b)',block),
            'proxy alternativo no vhost')
    routes=re.findall(r'(?im)^ProxyPass(?:Match)?[ \t]+(.+)$',block)
    ports=[]
    for route in routes:
        if route.rstrip().endswith('!'):continue
        destinations=re.findall(r'(?i)http://(?:localhost|127\.0\.0\.1):(\d+)(?=/|\s|["\']|$)',route)
        require(len(destinations)==1,'proxy nao local ou indireto')
        ports.extend(destinations)
    require(len(set(ports))==1,'proxy ambiguo')
    return ports[0]

def topology(app,mongo,networks,port,inventory):
    import ipaddress
    errors=[]
    def check(ok,msg):
        if not ok:errors.append(msg)
    check(app['Name']=='/p64383-final-app' and mongo['Name']=='/p64383-final-mongo'
          and app['Id']!=mongo['Id'] and app['State']['Running'] and mongo['State']['Running'],'containers Final incorretos')
    cfg=env(app)
    if cfg.get('APP_URL'):
        check(cfg['APP_URL'] in ('https://'+host,'https://'+host+'/'),'APP_URL divergente')
    for key in ('APOLLO_HOMOLOGATION_SHA','APOLLO_SOURCE_COMMIT'):
        check(not cfg.get(key) or cfg[key]==expected,key+' divergente')
    check(cfg.get('SERVE_FRONTEND_DIR','/app/web')=='/app/web','diretorio web divergente')
    name=cfg.get('DB_NAME','')
    check(re.fullmatch(r'apollo_[a-z0-9_]+',name) and 'prod' not in name
          and set(name.split('_')) & {'lab','final','homolog','homologacao'},'base sem marcador de isolamento')
    bindings=[(k,p) for k,entries in app['NetworkSettings']['Ports'].items() for p in entries or []]
    if port is not None:
        check(bindings==[(cfg.get('PORT','10000')+'/tcp',{'HostIp':'127.0.0.1','HostPort':port})],'vinculo de porta divergente')
    else:
        check(len(bindings)==1 and bindings[0][0]==cfg.get('PORT','10000')+'/tcp'
              and bindings[0][1].get('HostIp')=='127.0.0.1','publicacao da aplicacao nao exclusiva em loopback')
    internal,web=NETWORKS
    check(set(networks)==set(NETWORKS),'conjunto de redes Docker inesperado')
    check(set(app['NetworkSettings']['Networks'])=={internal,web},'redes do app divergentes')
    check(set(mongo['NetworkSettings']['Networks'])=={internal},'redes do Mongo divergentes')
    addresses={}
    for net_name,nodes in ((internal,(app,mongo)),(web,(app,))):
        network=networks.get(net_name)
        if not network:continue
        subnet,private=NETWORKS[net_name]
        check(network['Name']==net_name and network['Driver']=='bridge' and network.get('Internal') is private,
              net_name+': nome, driver ou Internal divergente')
        check([entry.get('Subnet') for entry in network['IPAM']['Config']]==[subnet],net_name+': subnet divergente')
        members=network.get('Containers') or {}
        check(set(members)=={node['Id'] for node in nodes},net_name+': membros inesperados')
        for node in nodes:
            attachment=node['NetworkSettings']['Networks'].get(net_name,{})
            observed=members.get(node['Id'],{})
            address=attachment.get('IPAddress','')
            try:
                ip_ok=ipaddress.ip_address(address) in ipaddress.ip_network(subnet) and (
                    ipaddress.ip_interface(observed.get('IPv4Address','')).ip==ipaddress.ip_address(address))
            except ValueError:ip_ok=False
            check(ip_ok and attachment.get('NetworkID')==network['Id'],
                  net_name+': identidade/IP divergente em '+node['Name'])
            addresses[net_name,node['Id']]=address
    check(len(set(addresses.values()))==len(addresses),'enderecos de rede duplicados')
    check(not any(mongo['NetworkSettings']['Ports'].values()),'mongo exposto')
    check('mongo' in mongo['Config']['Image'].lower() or any(
        os.path.basename(x)=='mongod' for x in mongo['Config'].get('Cmd') or []),'imagem Mongo desconhecida')
    data=[m for m in mongo['Mounts'] if m['Destination']=='/data/db']
    check(len(data)==1 and bool(data[0].get('RW')) and data[0].get('Type') in ('volume','bind'),
          'volume persistente do Mongo ausente ou somente leitura')
    for owner in (app,mongo):
        for mount in owner['Mounts']:
            if not mount.get('RW') and mount not in data:continue
            src=mount.get('Source','')
            check(src.startswith('/') and src!='/',owner['Name']+': origem de volume invalida')
            if not src.startswith('/') or src=='/':continue
            src=os.path.realpath(src)
            for ident,attached,ports in inventory:
                if ident==owner['Id']:continue
                for other in attached or []:
                    candidate=other.get('Source','')
                    same=mount.get('Name') and mount['Name']==other.get('Name')
                    if candidate.startswith('/'):
                        path=os.path.realpath(candidate)
                        same=same or os.path.commonpath([src,path]) in (src,path)
                    check(not same,owner['Name']+': volume gravavel compartilhado')
    for ident,_,ports in inventory:
        if ident!=app['Id'] and port is not None:
            check(not any(p.get('HostPort')==port for bindings in (ports or {}).values()
                          for p in bindings or []),'porta do proxy tambem publicada por outro container')
    require(not errors,'; '.join(dict.fromkeys(errors)))
    return addresses[internal,mongo['Id']]

def collect(errors,label,check):
    try:return check()
    except Exception as exc:
        detail=str(exc) if type(exc) is RuntimeError else type(exc).__name__
        errors.append(label+': '+detail)
        return None

def inspect(kind,name):
    args=('network','inspect',name) if kind=='network' else ('inspect','--type','container',name)
    return json.loads(run('docker',*args))[0]

def identify():
    errors=[]
    def apache_port():
        dump=sp.run(['httpd','-S'],stdout=sp.PIPE,stderr=sp.STDOUT,timeout=20,check=True).stdout.decode()
        return proxy_port(VHOST.read_text(),dump)
    def inventory():
        ids=run('docker','ps','-aq','--no-trunc').decode().split()
        require(ids,'inventario Docker vazio')
        rows=[json.loads(line) for line in run('docker','inspect','--type','container','--format',
            '[{{json .Id}},{{json .Mounts}},{{json .NetworkSettings.Ports}}]',*ids).splitlines()]
        require({row[0] for row in rows}==set(ids),'inventario Docker mudou')
        return rows
    port=collect(errors,'Apache',apache_port)
    app=collect(errors,'App',lambda:inspect('app','p64383-final-app'))
    mongo=collect(errors,'Mongo',lambda:inspect('mongo','p64383-final-mongo'))
    nets={name:collect(errors,name,lambda:inspect('network',name)) for name in NETWORKS}
    rows=collect(errors,'Inventario',inventory)
    peer=None
    if app and mongo:
        if rows is not None and not {app['Id'],mongo['Id']} <= {row[0] for row in rows}:
            errors.append('Inventario: IDs do Final ausentes')
        peer=collect(errors,'Topologia',lambda:topology(app,mongo,nets,port,rows or []))
    public=collect(errors,'Manifesto HTTPS',lambda:https('build-integrity.json'))
    if public is not None and (public.get('commit')!=expected or not public.get('files')):
        errors.append('Manifesto HTTPS: SHA ou arquivos divergentes')
    if port and app and peer and not errors:
        direct=collect(errors,'Manifesto proxy',lambda:json.loads(run('curl','-q','-fsS','--max-time','10',
            '--noproxy','*','-H','Host: '+host,'http://127.0.0.1:'+port+'/build-integrity.json')))
        disk=collect(errors,'Manifesto disco',lambda:json.loads(run('docker','exec',app['Id'],'cat','/app/web/build-integrity.json')))
        if direct!=public or disk!=public:errors.append('Manifestos HTTPS, proxy e disco divergentes')
    require(not errors,'; '.join(errors))
    identity=(app['Id'],app['Image'],mongo['Id'],mongo['Image'],tuple(nets[n]['Id'] for n in NETWORKS),
              peer,port,sha(VHOST.read_bytes()),sha(json.dumps([app['Mounts'],mongo['Mounts'],
              app['NetworkSettings']['Networks'],mongo['NetworkSettings']['Networks']],sort_keys=True).encode()))
    return app,mongo,peer,identity

def main():
    import fcntl
    global root
    lock_path='/run/apollo-catalogo-final.lock'
    lock=None
    if action!='preflight' or os.path.exists(lock_path):
        flags=os.O_RDONLY if action=='preflight' else os.O_CREAT|os.O_RDWR
        lock=os.fdopen(os.open(lock_path,flags|os.O_NOFOLLOW,0o600),'rb')
        fcntl.flock(lock,(fcntl.LOCK_SH if action=='preflight' else fcntl.LOCK_EX)|fcntl.LOCK_NB)
    issues=[]
    collect(issues,'Prontidao HTTPS',ready)
    files=Path(__file__).resolve().parent
    def read_menu():
        path=files/'dados.zip'
        require(path.stat().st_size<=24576000,'ZIP acima do limite')
        data=path.read_bytes()
        require(sha(data)==package_hash,'SHA-256 do pacote divergente')
        with zipfile.ZipFile(io.BytesIO(data)) as z:
            require(z.namelist()==['catalogo.json','detalhes.json'] and
                    sum(i.file_size for i in z.infolist())<=24576000 and
                    all(not i.flag_bits & 1 for i in z.infolist()) and z.testzip() is None,'ZIP de dados invalido')
        return data
    menu=collect(issues,'Cache',read_menu)
    script=collect(issues,'Motor',lambda:(files/'engine.py').read_text(encoding='utf-8'))
    seed=collect(issues,'Assinaturas demo',lambda:json.loads((files/'demo.json').read_bytes()))
    proofs={cp:collect(issues,'Checkpoint '+cp,lambda:previous_checkpoint(Path('/var/backups/apollo-menu-'+cp)))
            for cp in CHECKPOINTS}
    target=collect(issues,'Destino Final',identify)
    def capacity():
        require(shutil.disk_usage('/var/backups').free>2*1024**3,'menos de 2 GiB para o checkpoint')
        require(os.access('/var/backups',os.W_OK),'diretorio de checkpoint indisponivel')
    collect(issues,'Capacidade',capacity)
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
    audit=None
    preview=None
    if target and menu and script and seed is not None:
        app,mongo,peer,identity=target
        audit=collect(issues,'Catalogo e gravacoes parciais',lambda:job('audit'))
        if action in ('apply','preflight'):
            preview=collect(issues,'Plano somente leitura',lambda:job('preview'))
        if action in ('apply','preflight'):
            def monitor():
                require(job('monitor')['monitor']=='verified','historico de backup nao confirmado')
            collect(issues,'Backup externo',monitor)
    else:
        issues.append('Catalogo e backup nao consultados: identidade ou arquivos nao confirmados')
    if issues:
        raise RuntimeError('PRE-VALIDACAO BLOQUEADA:\n - '+'\n - '.join(issues))
    for cp,digest in proofs.items():print('Checkpoint somente inicializacao',cp,digest,flush=True)
    print('PRE-VALIDACAO OK: '+json.dumps(audit),flush=True)
    if action=='preflight':return
    require(identify()[3]==identity,'destino mudou apos a pre-validacao')
    root.mkdir(mode=0o700,parents=True,exist_ok=False)
    log('Checkpoint '+str(root))
    log('Final confirmado por vhost 443, porta local, duas redes, volumes e manifestos '+expected)
    log('Pacote '+package_hash)
    log('Estado anterior '+json.dumps(audit))
    if action=='apply' and audit['state']=='applied':
        state=job('monitor')
        if not audit.get('committed_at') or state.get('capture',0)<=audit['committed_at']:
            log('Lote ja aplicado. Backup posterior ainda nao comprovado. Sem nova escrita.')
            sys.exit(3)
        log('Lote ja aplicado. Backup posterior '+json.dumps(state)+' Sem nova escrita.');return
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
    require(all(trial.get(k)==preview.get(k) for k in ('before','created','categories','updated','demo')),
            'simulacao divergiu da pre-validacao somente leitura')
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
    audit=job('audit')
    require(audit['state']=='applied' and audit.get('committed_at'),'persistencia nao comprovada')
    log('Persistencia '+json.dumps(audit))
    for _ in range(121):
        try:
            state=job('monitor')
        except RuntimeError:state={}
        if state.get('monitor')=='verified' and state.get('capture',0)>max(started,audit['committed_at']):
            require(job('audit')==audit,'catalogo mudou apos a aplicacao')
            log('Novo backup verificado pelo monitor '+json.dumps(state));return
        time.sleep(15)
    log('PENDENTE backup posterior nao comprovado. Vendas suspensas.')
    sys.exit(3)
if __name__=='__main__':
    expected='96b41ee8acfc375abadafba946e6bb1e3b60b71a'
    host='final.apollo-pdv.com'
    package_hash,action=sys.argv[1:]
    require(action in ('preflight','apply','undo') and re.fullmatch('[a-f0-9]{64}',package_hash),'modo')
    root=Path('/var/backups/apollo-menu-'+uuid.uuid4().hex)
    try:
        main()
    except Exception as exc:
        print(str(exc) if type(exc) is RuntimeError else 'Execucao bloqueada: '+type(exc).__name__,flush=True)
        sys.exit(1)
