from pathlib import Path
from types import SimpleNamespace
from unittest.mock import patch
import json
import pytest
import host as h

h.host='final.apollo-pdv.com'
h.expected='a'*40
vhost='<VirtualHost *:443>\nServerName final.apollo-pdv.com\nProxyPass / http://127.0.0.1:18080/\n</VirtualHost>'
dump='port 443 namevhost final.apollo-pdv.com ('+str(h.VHOST)+':1)'
def fixtures():
    internal,web=h.NETWORKS
    def node(n):
        ip='192.168.64.'+str(n)
        return dict(Id=str(n),Name='/p64383-final-app' if n==3 else '/p64383-final-mongo',State=dict(Running=True),
            Config=dict(Env=['DB_NAME=apollo_p64383_final'],Image='mongo:7' if n==2 else 'app'),
            NetworkSettings=dict(Networks={internal:dict(NetworkID='n',IPAddress=ip)},Ports={}),
            Mounts=[],Image='sha256:'+str(n)*64)
    a,b=node(3),node(2)
    b['Image']=h.MONGO_ID
    a['NetworkSettings']['Networks'][web]=dict(NetworkID='w',IPAddress='192.168.80.2')
    a['NetworkSettings']['Ports']={'10000/tcp':[dict(HostIp='127.0.0.1',HostPort='18080')]}
    b['Mounts']=[dict(Source='/volumes/test',Destination='/data/db',Type='volume',RW=True,Name='p64383-final-data'),
                 dict(Source='/volumes/config',Destination='/data/configdb',Type='volume',RW=True,Name='config')]
    def net(name,identity,containers):
        subnet,private=h.NETWORKS[name]
        return dict(Id=identity,Name=name,Driver='bridge',Internal=private,IPAM={'Config':[{'Subnet':subnet}]},Containers=containers)
    networks={internal:net(internal,'n',{str(i):dict(IPv4Address='192.168.64.%d/20'%i) for i in [2,3]}),
              web:net(web,'w',{'3':{'IPv4Address':'192.168.80.2/20'}})}
    state=dict(Status='exited',Running=False,Restarting=False,StartedAt='old-start',FinishedAt='old-end')
    history=('1',h.MONGO_HISTORY,[dict(m) for m in b['Mounts']],{},state,{'Name':'no'})
    return a,b,networks,'18080',[history]

@pytest.mark.parametrize('url',[None,'','https://final.apollo-pdv.com','https://final.apollo-pdv.com/'])
def test_ok(url):
    a,b,n,p,m=fixtures()
    if url is not None:a['Config']['Env'].append('APP_URL='+url)
    assert h.topology(a,b,n,p,m)=='192.168.64.2'
    assert h.proxy_port(vhost,dump)==p

@pytest.mark.parametrize('value',['https://apollo-pdv.com','http://final.apollo-pdv.com','https://final.apollo-pdv.com.evil','https://final.apollo-pdv.com/x',' '])
def test_wrong_origin(value):
    args=fixtures()
    args[0]['Config']['Env'].append('APP_URL='+value)
    with pytest.raises(RuntimeError):h.topology(*args)

@pytest.mark.parametrize('change',[
    lambda a,b,n,m:a.update(Name='/production'),
    lambda a,b,n,m:b['State'].update(Running=False),
    lambda a,b,n,m:a['Config']['Env'].append('DB_NAME=apollo_pdv'),
    lambda a,b,n,m:a['Config']['Env'].append('DB_NAME=apollo_prod_final'),
    lambda a,b,n,m:a['Config']['Env'].append('APOLLO_HOMOLOGATION_SHA=wrong'),
    lambda a,b,n,m:a['Config']['Env'].append('SERVE_FRONTEND_DIR=/other'),
    lambda a,b,n,m:a['NetworkSettings']['Ports']['10000/tcp'][0].update(HostIp='0.0.0.0'),
    lambda a,b,n,m:a['NetworkSettings']['Ports']['10000/tcp'][0].update(HostPort='1234'),
    lambda a,b,n,m:b['NetworkSettings']['Ports'].update({'27017/tcp':[{}]}),
    lambda a,b,n,m:n['p64383-final-web']['Containers'].update(other={}),
    lambda a,b,n,m:n['p64383-final-net'].update(Driver='host'),
    lambda a,b,n,m:n['p64383-final-net'].update(Name='bridge'),
    lambda a,b,n,m:n['p64383-final-net'].update(Internal=False),
    lambda a,b,n,m:n['p64383-final-web'].update(Internal=True),
    lambda a,b,n,m:n['p64383-final-web']['IPAM']['Config'][0].update(Subnet='172.23.0.0/16'),
    lambda a,b,n,m:b['NetworkSettings']['Networks'].update(other={}),
    lambda a,b,n,m:b['NetworkSettings']['Networks']['p64383-final-net'].update(IPAddress='172.25.0.9'),
    lambda a,b,n,m:b['NetworkSettings']['Networks']['p64383-final-net'].update(NetworkID='other'),
    lambda a,b,n,m:b.update(Name='/other-mongo'),
    lambda a,b,n,m:b['Mounts'].clear(),
    lambda a,b,n,m:m.append(('other','/other',[{'Source':'/volumes/test'}],{},{},{})),
    lambda a,b,n,m:m.append(('other','/other',[{'Source':'/volumes'}],{},{},{})),
    lambda a,b,n,m:m.append(('other','/other',[],{'80/tcp':[{'HostPort':'18080'}]},{},{})),
    lambda a,b,n,m:m[0][4].update(Status='running',Running=True),
    lambda a,b,n,m:m[0][5].update(Name='always'),
    lambda a,b,n,m:m[0][2][1].update(Name='foreign'),
    lambda a,b,n,m:m[0][2].append(dict(Source='/volumes/test',Destination='/wrong',Type='volume',RW=True,Name='p64383-final-data'))])
def test_isolation(change):
    a,b,n,p,m=fixtures()
    change(a,b,n,m)
    with pytest.raises(RuntimeError):h.topology(a,b,n,p,m)

def test_topology_consolidates():
    a,b,n,p,m=fixtures()
    b['NetworkSettings']['Networks']['p64383-final-web']={}
    n['p64383-final-web']['Containers']['foreign']={}
    b['NetworkSettings']['Ports']['27017/tcp']=[{'HostIp':'0.0.0.0','HostPort':'27017'}]
    with pytest.raises(RuntimeError,match='redes do Mongo.*membros inesperados.*mongo exposto'):
        h.topology(a,b,n,p,m)

def test_other_container_named_in_mount_conflict():
    a,b,n,p,m=fixtures()
    conflict=dict(b['Mounts'][0],Destination='/foreign-db')
    m.append(('unrelated','/producao',[conflict],{},{},{}))
    with pytest.raises(RuntimeError,match=r'sobreposicao: .*p64383-final-mongo.* /data/db .*producao.* /foreign-db'):
        h.topology(a,b,n,p,m)

def test_historical_checkpoint_requires_matching_live_evidence():
    proof=dict(write_possible=True,baseline={'products':'before'},package='a'*64)
    assert 'sem escrita residual' in h.reconcile_checkpoint(proof,{'state':'absent','baseline':proof['baseline']},'a'*64)
    with pytest.raises(RuntimeError,match='possivel escrita'):
        h.reconcile_checkpoint(proof,{'state':'absent','baseline':{'products':'changed'}},'a'*64)

def test_mongo_digest_is_not_a_name_heuristic():
    _,mongo,*_=fixtures()
    mongo['Config']['Image']=h.MONGO_ID
    inspected={'Id':h.MONGO_ID,'RootFS':{'Layers':['sha256:'+'a'*64]}}
    process=('53059','/usr/bin/mongod',{})
    with patch.object(h,'run',side_effect=[json.dumps([inspected]).encode(),b'db version v7.0.45\n']):
        assert h.mongo_image(mongo,process)['version']==h.MONGO_VERSION
    mongo['Image']='sha256:'+'a'*64
    with pytest.raises(RuntimeError,match='ID imutavel'):h.mongo_image(mongo,process)

def test_real_wiredtiger_kernel_rows():
    posix='1: POSIX  ADVISORY  WRITE 53059 08:03:3282948 0 0'
    flock='2: FLOCK  ADVISORY  WRITE 53059 08:03:3282946 0 EOF'
    assert h.has_wiredtiger_lock([flock,posix],53059,8,3,3282948)
    assert h.has_wiredtiger_lock([posix.replace('  ','\t')],53059,8,3,3282948)
    for altered in (flock,flock.replace('3282946','3282948'),posix.replace('53059','53060'),
                    posix.replace('08:03','08:04'),posix.replace('3282948','3282946'),
                    posix.replace('WRITE','READ'),posix.replace('ADVISORY','MANDATORY'),
                    posix.replace(' 0 0',' 1 1'),posix.replace(' 0 0',' 0 EOF'),
                    posix.replace('1:','1: ->',1)):
        assert not h.has_wiredtiger_lock([altered],53059,8,3,3282948)

def test_real_docker_top_and_host_process():
    _,mongo,*_=fixtures()
    mongo['State']['Pid']=53059
    def links(path):
        return {'exe':'/usr/bin/mongod','pid':'pid:[100]','mnt':'mnt:[200]'}[path.name]
    with patch.object(h,'run',return_value=b'PID     COMMAND\n53059   mongod\n'),patch.object(h.os,'readlink',side_effect=links),patch.object(h.os.path,'samefile',return_value=True):
        assert h.mongo_process(mongo)==('53059','/usr/bin/mongod',{'pid':'pid:[100]','mnt':'mnt:[200]'})
        mongo['State']['Pid']=0
        with pytest.raises(RuntimeError,match='PID inicial'):h.mongo_process(mongo)

@pytest.mark.parametrize('v,d',[(vhost,''),(vhost,dump.replace('443','80')),(vhost,dump.replace('zz-','other-')),
    (vhost.replace('final.',''),dump),(vhost.replace('127.0.0.1','other'),dump),
    (vhost.replace('ProxyPass','ServerAlias other\nProxyPass'),dump),
    (vhost.replace('ProxyPass','ProxyPass /api http://127.0.0.1:8081/\nProxyPass'),dump),
    (vhost+vhost,dump)])
def test_bad_proxy(v,d):
    with pytest.raises(RuntimeError):h.proxy_port(v,d)

def test_checkpoint(tmp_path):
    with pytest.raises(RuntimeError):h.previous_checkpoint(tmp_path)
    event=tmp_path/'events'
    event.write_text('123 Checkpoint '+str(tmp_path)+'\n')
    assert h.previous_checkpoint(tmp_path)['events_sha256']==h.sha(event.read_bytes())
    event.write_text('123 Checkpoint '+str(tmp_path)+'\n124 APP_URL confere\n')
    assert not h.previous_checkpoint(tmp_path)['write_possible']
    event.write_text('1797027284 Checkpoint '+str(tmp_path)+'\n1797027284 Checkpoint anterior somente inicializacao 44fd44b2b698a532786952a3bcd899f79cfe8b8a4f4bb982277f8c31020599d5\n')
    assert h.previous_checkpoint(tmp_path)['predecessors']==['44fd44b2b698a532786952a3bcd899f79cfe8b8a4f4bb982277f8c31020599d5']
    (tmp_path/'antes.zip').touch()
    with pytest.raises(RuntimeError):h.previous_checkpoint(tmp_path)
    event.write_text('123 Checkpoint other\n')
    with pytest.raises(RuntimeError):h.previous_checkpoint(tmp_path)

@pytest.mark.parametrize('bad',['disk','https','direct','all',None])
def test_chain(tmp_path,bad):
    a,b,n,p,m=fixtures()
    cfg=tmp_path/'site.conf';cfg.write_text(vhost)
    def manifest(which):
        return dict(commit='x' if bad in (which,'all') else h.expected,files={'index.html':'a'})
    def run(*args,**kw):
        if args[0]=='curl':value=manifest('direct')
        elif args[1]=='image':value=[{'Id':b['Image'],'RootFS':{'Layers':[b['Image']]}}]
        elif args[1]=='exec':
            if args[-1]=='--version':return b'db version v7.0.45\n'
            if args[3]=='sh':return b'/usr/bin/mongod\n'
            value=manifest('disk')
        elif args[1]=='network':value=[n[args[-1]]]
        elif args[1]=='ps':return b'1\n2\n3'
        elif '--format' in args:return ('\n'.join(json.dumps(row) for row in
            [*m,('2','/p64383-final-mongo',b['Mounts'],{},{},{}),('3','/p64383-final-app',[],{},{},{})])).encode()
        else:value=[a if args[-1]=='p64383-final-app' else b]
        return json.dumps(value).encode()
    active=f'port 443 namevhost final.apollo-pdv.com ({cfg}:1)'
    with patch.object(h,'VHOST',cfg),patch.object(h,'https',return_value=manifest('https')),patch.object(h,'run',run),patch.object(h,'mongo_process',return_value=('101','/usr/bin/mongod',{})),patch.object(h,'wiredtiger_lock',return_value=('101',10,20)),patch.object(h.sp,'run',return_value=SimpleNamespace(stdout=active.encode())):
        if bad:
            with pytest.raises(RuntimeError):h.identify()
        else:assert h.identify()[2]=='192.168.64.2'

@pytest.mark.parametrize('component',['database','indexes','status','commit',None])
def test_ready(component):
    health=dict(status='ready',components=dict(database='reachable',indexes='healthy'))
    build=dict(commit=h.expected)
    if component=='commit':build['commit']='bad'
    elif component=='status':health['status']='bad'
    elif component:health['components'][component]='bad'
    with patch.object(h,'https',side_effect=[health,build]):
        if component:
            with pytest.raises(RuntimeError):h.ready()
        else:h.ready()

@pytest.mark.parametrize('bad',['build','missing','outside','stale','gap',None])
def test_mongo_and_monitor(tmp_path,monkeypatch,bad):
    import engine as e
    import time,datetime
    monitor=tmp_path/'monitor.json'
    points=[10,610,1210]
    if bad=='stale':points=[960,1560,2160]
    if bad=='gap':points=[10,1000,1600]
    stamp=lambda i:datetime.datetime.fromtimestamp(time.time()-i,datetime.timezone.utc).isoformat()
    monitor.write_text(json.dumps([dict(at=stamp(i),started_at=stamp(i+5),status='verified',sha256='1'*64) for i in points]))
    monkeypatch.setenv('APOLLO_CLOUD_BACKUP_STATUS_FILE','/other/status.json' if bad=='outside' else '/backup-monitor/status.json')
    if bad=='missing':monkeypatch.delenv('APOLLO_CLOUD_BACKUP_STATUS_FILE')
    monkeypatch.delenv('MONGO_URL',raising=False)
    monkeypatch.delenv('DB_NAME',raising=False)
    with (
        patch.object(e,'MongoClient',side_effect=AssertionError('monitor consultou Mongo')),
        patch.object(e.Path,'resolve',lambda self:self),
        patch.object(e.Path,'read_bytes',side_effect=[json.dumps(dict(commit='wrong' if bad=='build' else h.expected)).encode(),monitor.read_bytes()]),
        patch('builtins.print') as out,
    ):
        if bad in (None,'missing'):
            e.invoke('monitor',h.expected,[],None,'172.25.0.3')
            assert json.loads(out.call_args.args[0])['monitor']==('verified' if not bad else 'unavailable')
        else:
            with pytest.raises(ValueError):e.invoke('monitor',h.expected,[],None,'172.25.0.3')

def test_preview_does_not_write():
    import engine as e
    import io,zipfile
    from unittest.mock import MagicMock
    categories=[{'id':f'c{i}','name':f'cat {i}','station':'','sort':i} for i in range(11)]
    env=[{'key':k,'name':k,'auto_print':True} for k in ('cozinha','bar')]
    products=[dict(id=f'p{i}',name=f'produto {i}',description='',category_id=f'c{i%11}',
                   price=1,cost_price=0,code=f'CONSUMER-{i}',barcode='',image='photo' if i<117 else '',
                   sale_unit='un',stock_ingredient_id=None,channels=[],active=i<201,recipe=[],options=[],
                   station='consumer-espeteria-1',print_ticket=True) for i in range(207)]
    plan=dict(scope='espeteria',format='apollo_consumer_lab_v1',documents=dict(products=products,categories=categories,environments=env))
    data=io.BytesIO()
    with zipfile.ZipFile(data,'w') as z:
        z.writestr('catalogo.json',json.dumps(dict(plan=plan,sha256=e.sha(e.canon(plan)))))
        z.writestr('detalhes.json',json.dumps({f'p{i}':dict(id_consumer=i,description='') for i in range(207)}))
    db=MagicMock()
    cols={name:MagicMock() for name in ('categories','products','environments','apollo_catalog_checkpoints')}
    db.__getitem__.side_effect=cols.__getitem__
    for col in cols.values():col.find.return_value=[]
    cols['environments'].find.return_value=env
    cols['apollo_catalog_checkpoints'].find_one.return_value=None
    result=e.migrate(db,data.getvalue(),[],preview=True)
    assert result['created']==207 and result['categories']==11
    for col in cols.values():
        assert not any(call[0] in ('insert_one','update_one','replace_one','delete_one') for call in col.mock_calls)

def test_engine_diagnostic_excludes_credentials(capsys):
    script="def invoke():\n raise ValueError('mongodb://user:private@host')"
    with pytest.raises(SystemExit):exec(h.engine_call(script),{})
    message=capsys.readouterr().err
    assert 'ValueError code=none line=2' in message
    assert 'private' not in message

@pytest.mark.parametrize('args,raw',[
    (['--dbpath=/other'],b''),
    (['--dbpath','/data/db','--dbpath=/data/db'],b''),
    (['--config','relative'],b''),
    (['-f','/etc/mongod.conf'],b'storage: {dbPath: /other}'),
    (['--config=/etc/mongod.conf'],b'storage: {dbPath: /other, dbPath: /data/db}'),
    (['--configExpand','exec'],b''),
    (['--config','/config'],b'storage: {dbPath: {__exec: unsafe}}'),
])
def test_path_rejects_uncertainty(args,raw):
    with pytest.raises(RuntimeError):
        h.effective_path(['mongod',*args],lambda _:raw)

def test_config_digest():
    raw=b'storage:\n  dbPath: /data/db\n'
    assert h.effective_path(['mongod','--config=/config'],lambda _:raw)==h.sha(raw)
    assert h.effective_path(['/usr/bin/mongod','--replSet','private','--keyFile','/key'],None) is None

def test_storage_evidence(tmp_path):
    proc=tmp_path/'proc'
    source=proc/'root/data/db'
    source.mkdir(parents=True)
    (source/'WiredTiger.lock').touch()
    (proc/'cmdline').write_bytes(b'mongod\0--auth\0')
    (proc/'stat').write_text('12 (mongod) '+'0 '*19+'123')
    (proc/'mountinfo').write_text('191 182 0:60 / /data/db rw,nosuid - tmpfs tmpfs rw')
    (proc/'fd').mkdir()
    (proc/'fdinfo').mkdir()
    (proc/'fd/17').symlink_to(source/'WiredTiger.lock')
    info=proc/'fdinfo/17'
    info.write_text('mnt_id: 191\n')
    with patch.object(h.os,'readlink',return_value='/data/db/WiredTiger.lock'):
        assert h.storage_evidence(proc,source,'fixture')[:2]==('123','191')
        info.write_text('mnt_id: 192\n')
        with pytest.raises(RuntimeError,match='descritor'):
            h.storage_evidence(proc,source,'fixture')
        info.write_text('mnt_id: 191\n')
        (proc/'fd/17').unlink()
        (proc/'fd/17').touch()
        with pytest.raises(RuntimeError,match='descritor'):
            h.storage_evidence(proc,source,'fixture')
        with (proc/'mountinfo').open('a') as f:
            f.write('\n192 191 0:61 / /data/db/sub rw - tmpfs tmpfs rw')
        with pytest.raises(RuntimeError,match='montagem'):
            h.storage_evidence(proc,source,'fixture')

def test_registry_digest_and_image_config_must_match():
    _,mongo,*_=fixtures()
    mongo['Image']=h.MONGO_CONFIG_ID
    image={'Id':mongo['Image'],'RootFS':{'Layers':['sha256:'+'a'*64]}}
    process=('1','/usr/bin/mongod',{})
    with patch.object(h,'run',return_value=json.dumps([image]).encode()):
        with pytest.raises(RuntimeError,match='digest do registro'):
            h.mongo_image(mongo,process)
    image['RepoDigests']=['mongo@'+h.MONGO_ID]
    with patch.object(h,'run',side_effect=[json.dumps([image]).encode(),b'db version v7.0.45\n']):
        assert h.mongo_image(mongo,process)['id']==h.MONGO_CONFIG_ID

@pytest.mark.parametrize('raw',[
    b'uri: one\nuri: two',b'password: missingURI',b'uri: [bad]',b'uri: !custom bad',
    b'uri: one\nunknown: bad',b'uri: [incomplete'
])
def test_reject_backup_yaml(raw):
    yaml,_,_=h.yaml_module()
    with pytest.raises(RuntimeError):
        h.parse_config(yaml,raw)

def test_backup_uri_password_and_direct_connection():
    uri='mongodb://sample@127.0.0.1:27017/admin'
    assert h.backup_uri(dict(uri=uri,password='a@b: c'))=='mongodb://sample:a%40b%3A%20c@127.0.0.1:27017/admin?directConnection=true'
    for value in (uri,uri.replace('sample','sample:pw')+'?directConnection=false',
                  uri.replace('sample','sample:pw').replace('127.0.0.1','other')):
        with pytest.raises(RuntimeError):
            h.backup_uri(dict(uri=value))
    with pytest.raises(RuntimeError):
        h.backup_uri(dict(uri=uri.replace('sample','sample:pw'),password='duplicate'))

def test_reject_unverified_storage_before_auth():
    with patch.object(h,'backup_source') as source,pytest.raises(RuntimeError,match='dbPath'):
        h.admin_proof({},'apollo_final',{})
    source.assert_not_called()
