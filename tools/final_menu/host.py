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
            for line in reversed(r.stderr.decode(errors='replace').splitlines()):
                match=re.fullmatch(r'APOLLO_ERROR ([A-Za-z0-9_]+) code=(-?\d+|none) line=(\d+|none)(?: gate=([a-zA-Z ,:]+))?',line)
                if match:raise RuntimeError('motor '+line[len('APOLLO_ERROR '):])
            if b'executable file not found' in r.stderr:raise RuntimeError('executavel interno nao encontrado')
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
MONGO_ID='sha256:8bb4442761a63a8dda452744082cdac9644b429807eb977b42324a63cef59ca4'
MONGO_CONFIG_ID='sha256:bf46c3fd4f186a3569a6c8d180ee6f55e46cc81e98c0cadaee2f56718c84979f'
MONGO_VERSION='7.0.45'
MONGO_HISTORY='/p64383-final-mongo-pre-auth-20261211165052'
ADMIN_PROBE=r"""
const fs = require('fs');
function configured(key) {
    if (process.env[key] && process.env[key+'_FILE']) throw Error('ambiguous');
    if (process.env[key]) return process.env[key];
    if (process.env[key+'_FILE']) return fs.readFileSync(process.env[key+'_FILE'],'utf8').replace(/\r?\n+$/,'');
}
try {
    const user=configured('MONGO_INITDB_ROOT_USERNAME');
    const pass=configured('MONGO_INITDB_ROOT_PASSWORD');
    if (!user || !pass) { print(JSON.stringify({error:'existing Mongo admin credentials unavailable'})); quit(21); }
    const uri='mongodb://'+encodeURIComponent(user)+':'+encodeURIComponent(pass)+'@127.0.0.1:27017/admin?directConnection=true';
    const db=new Mongo(uri).getDB('admin');
    const names=db.runCommand({listDatabases:1,nameOnly:true,authorizedDatabases:false});

    const hello=db.runCommand({hello:1});
    const build=db.runCommand({buildInfo:1});
    if (![names,hello,build].every(result=>result.ok===1)) throw Error('command');
    print(JSON.stringify({names:names.databases.map(d=>d.name),
        writable:hello.isWritablePrimary,hosts:hello.hosts,set:hello.setName,version:build.version,revision:build.gitVersion}));
} catch(e) {
    print(JSON.stringify({error:'Mongo admin proof failed',code:Number.isInteger(e.code)?e.code:null}));
    quit(22);
}
"""

def admin_proof(mongo,db_name,provenance):
    result=sp.run(['docker','exec',mongo['Id'],'mongosh','--nodb','--norc','--quiet','--eval',ADMIN_PROBE],
                  capture_output=True,timeout=60)
    try:proof=json.loads(result.stdout)
    except (ValueError,UnicodeError):
        raise RuntimeError('prova administrativa indisponivel: mongosh '+str(result.returncode)) from None
    require(result.returncode==0 and 'error' not in proof,
            'prova administrativa recusada (mongosh '+str(result.returncode)+', Mongo '+str(proof.get('code'))+')')
    names=set(proof['names'])
    require(db_name in names and names<={'admin','config','local',db_name},'isolamento global do banco nao comprovado')
    require(provenance.get('storage_verified') is True,'dbPath sem prova independente')
    require(proof['writable'] and proof['set'] and len(proof['hosts'])==1,'replica administrativa nao exclusiva')
    require(proof['version']==provenance['version'] and
            (not provenance['git_version'] or proof['revision']==provenance['git_version']),'build administrativo divergente')
    return dict(database=db_name,dbpath='/data/db',replica=proof['set'],version=proof['version'],revision=proof['revision'])

def engine_call(script,*arguments):
    invocation='invoke('+','.join(repr(x) for x in arguments)+')'
    return ("import traceback,sys,re\n"
            "try:\n"
            f" exec(compile({script!r},'<apollo-engine>','exec'))\n"
            f" {invocation}\n"
            "except Exception as e:\n"
            " frames=[f.lineno for f in traceback.extract_tb(e.__traceback__) if f.filename=='<apollo-engine>']\n"
            " code=getattr(e,'code',None)\n"
            " kind=type(e).__name__\n"
            " detail=str(e) if type(e) is globals().get('GateError') and re.fullmatch('[a-zA-Z ,:]+',str(e)) else ''\n"
            " print('APOLLO_ERROR {} code={} line={}'.format(kind,code if type(code) is int else 'none',frames[-1] if frames else 'none')+(' gate='+detail if detail else ''),file=sys.stderr)\n"
            " sys.exit(1)\n")
def previous_checkpoint(path):
    require(path.is_dir() and not path.is_symlink(),'checkpoint anterior ausente')
    entries={p.name:p for p in path.iterdir()}
    require('events' in entries and all(p.is_file() and not p.is_symlink() for p in entries.values()),
            'checkpoint contem entradas nao regulares')
    unknown=set(entries)-{'events','antes.zip','SHA256SUMS'}
    require(not unknown,'checkpoint tem artefatos adicionais nao reconhecidos')
    events=entries['events']
    require(events.stat().st_size<=128*1024,'registro de eventos acima do limite')
    raw=events.read_bytes()
    lines=raw.decode().splitlines()
    require(lines and re.fullmatch(r'[0-9]+ Checkpoint '+re.escape(str(path)),lines[0]),
            'checkpoint inicial nao corresponde ao diretorio')
    phases=['inicializacao']
    baseline=None
    write_possible=False
    predecessors=[]
    package=None
    recorded_backup=None
    safe=('Checkpoint anterior somente inicializacao ','Final confirmado por vhost 443, ',
          'APP_URL ','Estado anterior ','Monitor externo ','Restauracao isolada OK')
    for index,line in enumerate(lines[1:],2):
        match=re.fullmatch(r'[0-9]+ (.+)',line)
        require(match,'linha de checkpoint invalida: '+str(index))
        event=match[1]
        if event.startswith('Checkpoint anterior somente inicializacao '):
            digest=event.split()[-1]
            require(re.fullmatch('[a-f0-9]{64}',digest),'hash de checkpoint precedente invalido')
            predecessors.append(digest)
            phases.append('verificacao do precedente')
        elif event.startswith('Pacote '):
            package=event[7:]
            require(re.fullmatch('[a-f0-9]{64}',package),'hash de pacote anterior invalido')
            phases.append('pacote')
        elif event.startswith('Backup verificado '):
            recorded_backup=event[len('Backup verificado '):]
            require(re.fullmatch('[a-f0-9]{64}',recorded_backup),'hash do backup anterior invalido')
            phases.append('backup')
        elif event.startswith('Simulacao '):
            baseline=json.loads(event[10:]).get('before')
            require(isinstance(baseline,dict) and set(baseline)=={'products','categories','environments'}
                    and all(re.fullmatch('[a-f0-9]{64}',str(v)) for v in baseline.values()),
                    'simulacao anterior sem assinaturas de origem')
            write_possible=True
            phases.append('simulacao')
        elif event.startswith(('Aplicacao ','Persistencia ','Novo backup verificado pelo monitor ',
                                'Falha na aplicacao.','Sem lote confirmado para reverter',
                                'PENDENTE backup posterior','Lote ja aplicado','{')):
            write_possible=True
            phases.append('possivel escrita')
        elif event.startswith(safe):
            phases.append('verificacao')
        else:
            raise RuntimeError('evento nao reconhecido na linha '+str(index)+' SHA-256 '+sha(event.encode()))
    if recorded_backup or 'antes.zip' in entries or 'SHA256SUMS' in entries:
        require({'antes.zip','SHA256SUMS'} <= entries.keys() and entries['SHA256SUMS'].stat().st_size<1024,
                'backup anterior sem par de manifesto')
        match=re.fullmatch(r'([a-f0-9]{64})  antes\.zip\n?',entries['SHA256SUMS'].read_text())
        require(match,'manifesto do backup anterior invalido')
        digest=hashlib.sha256()
        with entries['antes.zip'].open('rb') as file:
            for chunk in iter(lambda:file.read(1024*1024),b''):digest.update(chunk)
        require(digest.hexdigest()==match[1] and recorded_backup in (None,match[1]),
                'integridade do backup anterior divergente')
    return dict(events_sha256=sha(raw),phases=list(dict.fromkeys(phases)),
                write_possible=write_possible,baseline=baseline,package=package,predecessors=predecessors)

def reconcile_checkpoint(proof,audit,package_hash):
    if not proof['write_possible']:return 'rastros anteriores a transacao'
    require(proof['package']==package_hash,'checkpoint com possivel escrita de outro lote ou lote desconhecido')
    if audit['state']=='applied':
        return 'lote ja aplicado; diario e assinaturas atuais conferem'
    require(proof['baseline'] and audit['baseline']==proof['baseline'],
            'possivel escrita anterior sem diario aplicado ou firmas de catalogo equivalentes')
    return 'catalogo atual coincide com a linha de base anterior; sem escrita residual do lote'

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

def mount_role(node,mount):
    dst=mount.get('Destination','').lower()
    if node['Name'].endswith('-mongo') and (dst=='/data/db' or dst.startswith('/data/db/')):
        return 'dados Mongo'
    if 'backup' in dst or 'restore' in dst:return 'backup'
    if dst=='/data/configdb' or re.search(r'(^|/)(?:etc|config|keyfile)(?:/|$)',dst):
        return 'configuracao'
    return 'auxiliar'

def mount_description(node,mount):
    access='RW' if mount.get('RW') else 'RO'
    return f"{node['Name']} ({mount_role(node,mount)}, {access}): {mount.get('Source','?')} -> {mount.get('Destination','?')}"

def mongo_process(mongo):
    processes=run('docker','top',mongo['Id'],'-eo','pid,comm').decode()
    pids=re.findall(r'(?m)^\s*([1-9][0-9]*)[ \t]+mongod[ \t]*$',processes)
    require(len(pids)==1,'Docker top nao comprovou um unico mongod')
    pid=pids[0]
    init=mongo['State']['Pid']
    require(type(init) is int and init>0 and mongo['State']['Running'],'PID inicial do container invalido')
    proc=Path('/proc')/pid
    namespaces={}
    for name in ('pid','mnt'):
        namespaces[name]=os.readlink(proc/'ns'/name)
        require(namespaces[name]==os.readlink(Path('/proc')/str(init)/'ns'/name),
                'namespace do mongod diverge do PID inicial do container: '+name)
    binary=os.readlink(proc/'exe')
    require(re.fullmatch(r'(?:/[a-zA-Z0-9_.-]+)+/mongod',binary),'executavel efetivo do mongod invalido')
    require(os.path.samefile(proc/'exe',proc/'root'/binary.lstrip('/')),
            'executavel efetivo diverge do arquivo na raiz do container')
    print('Processo Mongo '+json.dumps(dict(pid=int(pid),init=init,binary=binary,namespaces=namespaces)),flush=True)
    return pid,binary,namespaces

def mongo_image(mongo,process):
    ident=mongo['Image']
    require(ident in (MONGO_ID,MONGO_CONFIG_ID),'ID imutavel do Mongo difere do comprovado')
    image=json.loads(run('docker','image','inspect',ident))[0]
    if ident==MONGO_CONFIG_ID:
        require('mongo@'+MONGO_ID in (image.get('RepoDigests') or []),'digest do registro divergente')
    layers=image.get('RootFS',{}).get('Layers') or []
    require(image['Id']==ident and layers and all(re.fullmatch(r'sha256:[a-f0-9]{64}',x) for x in layers),
            'ID ou camadas da imagem Mongo nao comprovados')
    _,binary,_=process
    require(not any(binary==m['Destination'] or binary.startswith(m['Destination'].rstrip('/')+'/')
                    for m in mongo['Mounts']),'executavel Mongo sobreposto por montagem')
    version=run('docker','exec',mongo['Id'],binary,'--version').decode()
    found=re.search(r'(?m)^db version v([0-9]+\.[0-9]+\.[0-9]+[a-zA-Z0-9.+-]*)\s*$',version)
    git=re.search(r'"gitVersion"\s*:\s*"([a-f0-9]{40})"',version)
    require(found and found[1]==MONGO_VERSION,'versao do processo Mongo difere da comprovada')
    refs=[value for value in image.get('RepoDigests') or []
          if re.fullmatch(r'[a-zA-Z0-9_./:-]+@sha256:[a-f0-9]{64}',value)]
    labels=image.get('Config',{}).get('Labels') or {}
    source=labels.get('org.opencontainers.image.source','')
    revision=labels.get('org.opencontainers.image.revision','')
    tag=mongo['Config'].get('Image','')
    entry=(mongo['Config'].get('Entrypoint') or [None])[0]
    cmd=(mongo['Config'].get('Cmd') or [None])[0]
    def executable(value):
        return value if isinstance(value,str) and re.fullmatch(r'[a-zA-Z0-9_./-]+',value) else None
    result=dict(id=ident,binary=binary,version=found[1],git_version=git[1] if git else None,
                rootfs_sha256=sha(json.dumps(layers).encode()),repo_digests=refs,
                source=source if re.fullmatch(r'https://[a-zA-Z0-9.-]+/[a-zA-Z0-9_/.-]+',source) else None,
                revision=revision if re.fullmatch('[a-f0-9]{40,64}',revision) else None,
                configured_image=tag if re.fullmatch(r'[a-zA-Z0-9_./:@-]+',tag) else None,
                entrypoint=executable(entry),command=executable(cmd))
    print('Mongo efetivo '+json.dumps(result),flush=True)
    return result

def history_record(inventory):
    matches=[row for row in inventory if row[1]==MONGO_HISTORY]
    require(len(matches)==1,'container historico esperado ausente ou ambiguo')
    record=matches[0]
    state,policy=record[4:6]
    require(state['Status']=='exited' and not state['Running'] and not state['Restarting'],
            'historico deve permanecer desligado')
    name=policy.get('Name')
    if name=='unless-stopped':
        require(re.fullmatch('[0-9a-f]{64}',record[0]),'ID historico invalido')
        docker_root=Path(run('docker','info','--format','{{.DockerRootDir}}').decode().strip())
        config=docker_root/'containers'/record[0]/'config.v2.json'
        require(docker_root.is_absolute() and config.is_file() and not config.is_symlink()
                and config.stat().st_size<1024*1024,'estado persistido de parada Docker indisponivel')
        meta=json.loads(config.read_bytes())
        require(meta.get('ID')==record[0] and meta.get('HasBeenManuallyStopped') is True,
                'Docker nao comprovou a parada manual exigida por unless-stopped')
    else:
        require(name in ('','no'),'historico tem politica de reinicio automatico')
    return record

def has_wiredtiger_lock(lines,pid,major,minor,inode):
    for line in lines:
        fields=line.split()
        if len(fields)!=8 or not re.fullmatch(r'\d+:',fields[0]):
            continue
        if fields[1:5]!=['POSIX','ADVISORY','WRITE',str(pid)] or fields[6:]!=['0','0']:
            continue
        device=re.fullmatch(r'([a-fA-F0-9]+):([a-fA-F0-9]+):(\d+)',fields[5])
        if device and (int(device[1],16),int(device[2],16),int(device[3]))==(major,minor,inode):
            return True
    return False

def config_path(raw):
    import yaml
    class Strict(yaml.SafeLoader):
        def construct_mapping(self,node,deep=False):
            result=super().construct_mapping(node,deep)
            require(len(result)==len(node.value),'chave YAML ambigua')
            return result
    require(len(raw)<=1048576 and b'__exec' not in raw and b'__rest' not in raw,'configuracao dinamica')
    doc=yaml.load(raw,Loader=Strict)
    require(isinstance(doc,dict) and 'storage.dbPath' not in doc,'configuracao ambigua')
    storage=doc.get('storage',{})
    require(isinstance(storage,dict),'storage invalido')
    return storage.get('dbPath','/data/db')

def effective_path(argv,reader):
    require(argv and Path(argv[0]).name=='mongod','argv do mongod invalido')
    seen=set()
    digest=None
    args=iter(argv[1:])
    for arg in args:
        key,eq,val=arg.partition('=')
        key=key.lstrip('-').lower()
        if not arg.startswith('-'):continue
        require(not key.startswith(('configexpand','configsvr')),'opcao de armazenamento nao suportada')
        if key not in ('dbpath','config','f'):
            require(not key.startswith(('dbp','conf','f')) or key in ('fork','filepermissions'),
                    'opcao de armazenamento ambigua')
            continue
        key='config' if key=='f' else key
        require(key not in seen,'argumento duplicado')
        seen.add(key)
        if not eq:val=next(args,None)
        if key=='config':
            require(val and val.startswith('/') and '..' not in Path(val).parts,'config deve ser absoluto')
            raw=reader(val)
            digest=sha(raw)
            val=config_path(raw)
        require(val in ('/data/db','/data/db/'),'dbPath divergente')
    return digest

def storage_evidence(proc,source,container):
    cmd=(proc/'cmdline').read_bytes()
    require(cmd.endswith(b'\0'),'cmdline incompleta')
    digest=effective_path(cmd[:-1].decode().split('\0'),lambda p:run('docker','exec',container,'cat','--',p))
    root=proc/'root/data/db'
    require(os.path.samefile(root,source),'diretorio do volume divergente')
    mounts=[line.split() for line in (proc/'mountinfo').read_text().splitlines()]
    data=[m for m in mounts if m[4]=='/data/db' or m[4].startswith('/data/db/')]
    require(len(data)==1 and data[0][4]=='/data/db' and 'rw' in data[0][5].split(','),'montagem ambigua')
    file=source/'WiredTiger.lock'
    require(file.is_file() and not file.is_symlink() and file.stat().st_nlink==1,'lock irregular')
    for fd in (proc/'fd').iterdir():
        try:
            if os.readlink(fd)=='/data/db/WiredTiger.lock' and os.path.samefile(fd,file):
                info=(proc/'fdinfo'/fd.name).read_text()
                if re.findall(r'(?m)^mnt_id:\s*(\d+)$',info)==[data[0][0]]:
                    start=(proc/'stat').read_text().rsplit(')',1)[1].split()[19]
                    return start,data[0][0],sha(cmd),digest
        except FileNotFoundError:continue
    raise RuntimeError('descritor WiredTiger no mount efetivo ausente')

def wiredtiger_lock(mongo,process):
    data=next(m for m in mongo['Mounts'] if m['Destination']=='/data/db')
    volume=json.loads(run('docker','volume','inspect','p64383-final-data'))[0]
    require(volume['Name']==data['Name'] and Path(volume['Mountpoint']).resolve()==Path(data['Source']).resolve(),
            'ponto de montagem do volume Mongo divergente')
    pid,_,namespaces=process
    file=Path(data['Source'])/'WiredTiger.lock'
    require(os.path.samefile(file,Path('/proc')/pid/'root/data/db/WiredTiger.lock'),
            'lock WiredTiger nao pertence ao volume do processo')
    evidence=storage_evidence(Path('/proc')/pid,file.parent,mongo['Id'])
    stat=file.stat()
    major,minor=os.major(stat.st_dev),os.minor(stat.st_dev)
    require(has_wiredtiger_lock(Path('/proc/locks').read_text().splitlines(),pid,major,minor,stat.st_ino),
            f'lock POSIX WRITE byte 0 nao confirmado: PID {pid}, dispositivo {major:x}:{minor:x}, inode {stat.st_ino}')
    print('dbPath /data/db confirmado '+json.dumps(dict(start=evidence[0],mount_id=evidence[1],
          argv_sha256=evidence[2],config_sha256=evidence[3],volume=data['Name'])),flush=True)
    print(f'Bloqueio exclusivo WiredTiger confirmado: PID {pid}, dispositivo {major:x}:{minor:x}, inode {stat.st_ino}',flush=True)
    return pid,stat.st_dev,stat.st_ino,namespaces,evidence

def historical_mount(owner,mount,peer_name,peer_mount,history):
    return (history is not None and owner['Name']=='/p64383-final-mongo' and peer_name==MONGO_HISTORY
            and mount.get('Type')==peer_mount.get('Type')=='volume' and bool(mount.get('Name'))
            and mount.get('Name')==peer_mount.get('Name') and mount.get('Source')==peer_mount.get('Source')
            and mount.get('Destination')==peer_mount.get('Destination') in ('/data/db','/data/configdb')
            and (mount['Destination']!='/data/db' or mount['Name']=='p64383-final-data'))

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
    history=collect(errors,'Historico',lambda:history_record(inventory))
    data=[m for m in mongo['Mounts'] if m['Destination']=='/data/db']
    check(len(data)==1 and bool(data[0].get('RW')) and data[0].get('Type')=='volume'
          and data[0].get('Name')=='p64383-final-data','volume p64383-final-data exclusivo do Mongo nao confirmado')
    if history:
        for destination in ('/data/db','/data/configdb'):
            mounts=[m for m in mongo['Mounts'] if m['Destination']==destination]
            previous=[m for m in history[2] if m['Destination']==destination]
            check(len(mounts)==len(previous)==1 and historical_mount(mongo,mounts[0],MONGO_HISTORY,previous[0],history),
                  'montagem historica nao corresponde exatamente em '+destination)
    for owner in (app,mongo):
        for mount in owner['Mounts']:
            print('Montagem Final '+mount_description(owner,mount),flush=True)
            src=mount.get('Source','')
            check(src.startswith('/') and src!='/',owner['Name']+': origem de volume invalida')
            if not src.startswith('/') or src=='/':continue
            src=os.path.realpath(src)
            for ident,other_name,attached,ports,state,policy in inventory:
                if ident==owner['Id']:continue
                for other in attached or []:
                    candidate=other.get('Source','')
                    same=mount.get('Name') and mount['Name']==other.get('Name')
                    if candidate.startswith('/'):
                        path=os.path.realpath(candidate)
                        same=same or os.path.commonpath([src,path]) in (src,path)
                        if not same and os.path.exists(src) and os.path.exists(path):
                            same=os.path.samefile(src,path)
                    if same:
                        peer_node={'Name':other_name}
                        effective=f" [origens resolvidas: {src} | {os.path.realpath(candidate)}]" if candidate.startswith('/') else ''
                        description=mount_description(owner,mount)+' <> '+mount_description(peer_node,other)+effective
                        if historical_mount(owner,mount,other_name,other,history):
                            print('Montagem historica permitida, container desligado '+description,flush=True)
                        elif mount.get('RW') or mount_role(peer_node,other)=='dados Mongo':
                            check(False,'sobreposicao: '+description)
    for ident,_,_,ports,_,_ in inventory:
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
            '[{{json .Id}},{{json .Name}},{{json .Mounts}},{{json .NetworkSettings.Ports}},{{json .State}},{{json .HostConfig.RestartPolicy}}]',*ids).splitlines()]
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
    process=collect(errors,'Processo Mongo',lambda:mongo_process(mongo)) if mongo else None
    provenance=collect(errors,'Imagem Mongo',lambda:mongo_image(mongo,process)) if process else None
    storage_lock=collect(errors,'Exclusao de acesso simultaneo ao volume',lambda:wiredtiger_lock(mongo,process)) if peer and process else None
    if provenance and storage_lock:provenance['storage_verified']=True
    public=collect(errors,'Manifesto HTTPS',lambda:https('build-integrity.json'))
    if public is not None and (public.get('commit')!=expected or not public.get('files')):
        errors.append('Manifesto HTTPS: SHA ou arquivos divergentes')
    if port and app:
        direct=collect(errors,'Manifesto proxy',lambda:json.loads(run('curl','-q','-fsS','--max-time','10',
            '--noproxy','*','-H','Host: '+host,'http://127.0.0.1:'+port+'/build-integrity.json')))
        disk=collect(errors,'Manifesto disco',lambda:json.loads(run('docker','exec',app['Id'],'cat','/app/web/build-integrity.json')))
        if direct!=public or disk!=public:errors.append('Manifestos HTTPS, proxy e disco divergentes')
    require(not errors,'; '.join(errors))
    identity=(app['Id'],app['Image'],mongo['Id'],mongo['Image'],tuple(nets[n]['Id'] for n in NETWORKS),
              peer,port,sha(VHOST.read_bytes()),sha(json.dumps([app['Mounts'],mongo['Mounts'],
              app['NetworkSettings']['Networks'],mongo['NetworkSettings']['Networks']],sort_keys=True).encode()))
    old=history_record(rows)
    return app,mongo,peer,identity+(old[0],old[4]['StartedAt'],old[4]['FinishedAt'],storage_lock,provenance)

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
    first,second=(proofs[cp] for cp in CHECKPOINTS)
    if first and second and first['events_sha256'] not in second['predecessors']:
        issues.append('Checkpoints: o segundo nao referencia o hash efetivo do primeiro')
    for cp,proof in proofs.items():
        if proof:print('Checkpoint',cp,proof['events_sha256'],', '.join(proof['phases']),flush=True)
    target=collect(issues,'Destino Final',identify)
    def capacity():
        require(shutil.disk_usage('/var/backups').free>2*1024**3,'menos de 2 GiB para o checkpoint')
        require(os.access('/var/backups',os.W_OK),'diretorio de checkpoint indisponivel')
    collect(issues,'Capacidade',capacity)
    def job(mode,base=None,backup=None,container=None):
        provenance=identity[-1]
        call=engine_call(script,mode,expected,seed,base,peer,provenance,attestation)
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
    attestation=None
    if target and menu and script and seed is not None:
        app,mongo,peer,identity=target
        def verify_admin():
            return admin_proof(mongo,env(app)['DB_NAME'],identity[-1])
        attestation=collect(issues,'Isolamento administrativo do Mongo',verify_admin)
        if attestation:
            print('Prova administrativa '+json.dumps(attestation),flush=True)
            audit=collect(issues,'Catalogo e gravacoes parciais',lambda:job('audit'))
        else:
            issues.append('Catalogo e plano nao consultados: falta prova administrativa independente')
        if audit:
            for cp,proof in proofs.items():
                if proof:
                    def reconcile():
                        outcome=reconcile_checkpoint(proof,audit,package_hash)
                        print('Checkpoint reconciliado',cp,proof['events_sha256'],outcome,flush=True)
                    collect(issues,'Reconciliacao '+cp,reconcile)
        if attestation and action in ('apply','preflight'):
            preview=collect(issues,'Plano somente leitura',lambda:job('preview'))
        if action in ('apply','preflight'):
            def monitor():
                mounts=[m for m in app['Mounts'] if m['Destination']=='/backup-monitor']
                require(len(mounts)==1 and mounts[0].get('RW') is False,'montagem do monitor nao e somente leitura')
                require(job('monitor')['monitor']=='verified','historico de backup nao confirmado')
            collect(issues,'Backup externo',monitor)
    else:
        issues.append('Catalogo e backup nao consultados: identidade ou arquivos nao confirmados')
    if issues:
        raise RuntimeError('PRE-VALIDACAO BLOQUEADA:\n - '+'\n - '.join(issues))
    print('PRE-VALIDACAO OK: '+json.dumps(audit),flush=True)
    if action=='preflight':return
    require(identify()[3]==identity,'destino mudou apos a pre-validacao')
    require(verify_admin()==attestation,'prova administrativa mudou apos validação')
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
    tmp=run('docker','run','--network','none','--rm','-d','--memory=1g','--tmpfs','/data/db:rw,size=1g','--tmpfs','/data/configdb:rw,size=64m',
            '--entrypoint',identity[-1]['binary'],mongo['Image'],'--dbpath','/data/db','--bind_ip','127.0.0.1',
            '--wiredTigerCacheSizeGB','0.25',*(['--replSet','private'] if action=='apply' else [])).decode().strip()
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
    require(verify_admin()==attestation,'prova administrativa mudou durante o ensaio')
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
        require(identify()[3]==identity,'historico ou destino mudou antes da transacao')
        require(verify_admin()==attestation,'prova administrativa mudou antes da transacao')
        result=job('apply',trial['before'])
        require(not result.get('replay'),'lote concorrente')
        require(all(result[k]==trial[k] for k in ('created','categories','updated','demo')),'simulacao divergiu')
        require(identify()[3]==identity,'historico ou destino mudou durante a transacao')
        ready()
        log('Aplicacao '+json.dumps(result))
    except Exception:
        log('Falha na aplicacao. Tentando retorno condicionado ao estado do lote.')
        require(identify()[3]==identity,'destino alterado. Verificar checkpoint antes do retorno')
        if 'result' in locals() and not result.get('replay') and job('audit')['state']=='applied':
            log(str(job('undo')))
        else:
            log('Sem autoria confirmada para reverter. Conferir checkpoint.')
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
