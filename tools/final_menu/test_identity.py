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
    def node(n):
        ip='172.25.0.'+str(n)
        return dict(Id=str(n),Name='/p64383-final-app' if n==2 else '/mongo',State=dict(Running=True),
            Config=dict(Env=['DB_NAME=apollo_p64383_final'],Image='mongo:7' if n==3 else 'app'),
            NetworkSettings=dict(Networks={'lab':dict(NetworkID='n',IPAddress=ip)},Ports={}),
            Mounts=[],Image='sha256:'+str(n)*64)
    a,b=node(2),node(3)
    a['NetworkSettings']['Ports']={'10000/tcp':[dict(HostIp='127.0.0.1',HostPort='18080')]}
    b['Mounts']=[dict(Source='/volumes/test',Destination='/data/db')]
    net=dict(Id='n',Name='lab',Driver='bridge',Containers={str(i):dict(IPv4Address='172.25.0.%d/16'%i) for i in [2,3]})
    return a,b,net,'18080',[]

@pytest.mark.parametrize('url',[None,'','https://final.apollo-pdv.com','https://final.apollo-pdv.com/'])
def test_ok(url):
    a,b,n,p,m=fixtures()
    if url is not None:a['Config']['Env'].append('APP_URL='+url)
    assert h.topology(a,b,n,p,m)=='172.25.0.3'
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
    lambda a,b,n,m:n['Containers'].update(other={}),
    lambda a,b,n,m:n.update(Driver='host'),
    lambda a,b,n,m:n.update(Name='bridge'),
    lambda a,b,n,m:b['NetworkSettings']['Networks'].update(other={}),
    lambda a,b,n,m:b['NetworkSettings']['Networks']['lab'].update(IPAddress='172.25.0.9'),
    lambda a,b,n,m:b['NetworkSettings']['Networks']['lab'].update(NetworkID='other'),
    lambda a,b,n,m:b['Config'].update(Image='unknown'),
    lambda a,b,n,m:b['Mounts'].clear(),
    lambda a,b,n,m:m.append(('other',[{'Source':'/volumes/test'}])),
    lambda a,b,n,m:m.append(('other',[{'Source':'/volumes'}]))])
def test_isolation(change):
    a,b,n,p,m=fixtures()
    change(a,b,n,m)
    with pytest.raises(RuntimeError):h.topology(a,b,n,p,m)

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
    assert h.previous_checkpoint(tmp_path)==h.sha(event.read_bytes())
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
        elif args[1]=='exec':value=manifest('disk')
        elif args[1]=='network':value=[n]
        elif args[1]=='ps':return b'2\n3'
        elif '--format' in args:return b'["2",[]]\n["3",[]]'
        else:value=[a if args[-1]=='p64383-final-app' else b]
        return json.dumps(value).encode()
    with patch.object(h,'VHOST',cfg),patch.object(h,'https',return_value=manifest('https')),patch.object(h,'run',run),patch.object(h.sp,'run',return_value=SimpleNamespace(stdout=dump.replace(str(h.VHOST),str(cfg)).replace('/etc/httpd/conf.d/zz-apollo-p64383-final-https.conf',str(cfg)).encode())):
        if bad:
            with pytest.raises(RuntimeError):h.identify()
        else:assert h.identify()[2]=='172.25.0.3'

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

@pytest.mark.parametrize('bad',['build','database','uri','dns','primary','set','peers','other','collections','missing','stale','gap',None])
def test_mongo_and_monitor(tmp_path,monkeypatch,bad):
    import engine as e
    from unittest.mock import MagicMock
    import time,datetime
    monitor=tmp_path/'monitor.json'
    points=[10,610,1210]
    if bad=='stale':points=[960,1560,2160]
    if bad=='gap':points=[10,1000,1600]
    monitor.write_text(json.dumps([dict(at=datetime.datetime.fromtimestamp(time.time()-i,datetime.timezone.utc).isoformat(),status='verified',sha256='1'*64) for i in points]))
    monkeypatch.setenv('APOLLO_CLOUD_BACKUP_STATUS_FILE',str(monitor))
    if bad=='missing':monkeypatch.delenv('APOLLO_CLOUD_BACKUP_STATUS_FILE')
    monkeypatch.setenv('MONGO_URL','mongodb://mongo:27017/'+('other' if bad=='uri' else 'apollo_final'))
    monkeypatch.setenv('DB_NAME','apollo_prod' if bad=='database' else 'apollo_final')
    cl=MagicMock()
    cl.admin.command.return_value=dict(isWritablePrimary=bad!='primary',setName=None if bad=='set' else 'rs',hosts=['m','o'] if bad=='peers' else ['m'])
    cl.list_database_names.return_value=['apollo_final','admin']+(['other'] if bad=='other' else [])
    cl.__getitem__.return_value.list_collection_names.return_value=[] if bad=='collections' else ['products','employees','environments','categories']
    with patch.object(e,'MongoClient',return_value=cl),patch.object(e.Path,'read_bytes',side_effect=[json.dumps(dict(commit='wrong' if bad=='build' else h.expected)).encode(),monitor.read_bytes()]),patch('socket.gethostbyname',return_value='172.25.0.9' if bad=='dns' else '172.25.0.3'),patch('builtins.print') as out:
        if bad in (None,'missing'):
            e.invoke('monitor',h.expected,[],None,'172.25.0.3')
            assert json.loads(out.call_args.args[0])['monitor']==('verified' if not bad else 'unavailable')
        else:
            with pytest.raises(ValueError):e.invoke('monitor',h.expected,[],None,'172.25.0.3')
