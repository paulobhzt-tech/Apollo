from route_fixture import destinations, origins, station
import contextlib
import io
import json
import os
import time
import zipfile
from unittest.mock import patch

import pytest
from pymongo import MongoClient
from pymongo.errors import OperationFailure, PyMongoError

import engine as e
import host as h

pytestmark = pytest.mark.skipif(os.getenv("APOLLO_RUN_MONGO_INTEGRATION") != "1", reason="requires isolated authenticated replica")


def check_fixture_storage():
    # Only for the disposable replica. Probe from the same UID and namespace.
    def read(*args):
        return h.run('docker','exec','-u','mongodb','apollo-menu-ci',*args)
    assert read('readlink','/proc/1/exe').strip()==b'/usr/bin/mongod'
    for ns in ('mnt','pid'):
        assert read('readlink','/proc/1/ns/'+ns)==read('readlink','/proc/self/ns/'+ns)
    argv=read('cat','/proc/1/cmdline').decode().rstrip('\0').split('\0')
    assert '--keyFile' in argv and '--auth' in argv
    h.effective_path(argv,lambda path:read('cat','--',path))
    mounts=[line.split() for line in read('cat','/proc/1/mountinfo').decode().splitlines()
            if line.split()[4]=='/data/db']
    assert len(mounts)==1 and 'rw' in mounts[0][5].split(',')
    path='/data/db/WiredTiger.lock'
    fd=read('sh','-ec','for f in /proc/1/fd/*; do if [ "$(readlink "$f")" = /data/db/WiredTiger.lock ]; then echo "${f##*/}"; fi; done').decode().strip()
    assert fd.isdigit()
    info=read('cat','/proc/1/fdinfo/'+fd).decode().splitlines()
    assert [l.split()[1] for l in info if l.startswith('mnt_id:')]==[mounts[0][0]]
    stat=read('stat','-Lc','%d %i',path)
    assert stat==read('stat','-Lc','%d %i','/proc/1/fd/'+fd)
    device,inode=map(int,stat.split())
    locks=read('cat','/proc/locks').decode().splitlines()
    assert h.has_wiredtiger_lock(locks,1,os.major(device),os.minor(device),inode)
    return True


def test_real_limited_account_with_separate_admin(monkeypatch):
    root_uri = "mongodb://fixtureRoot:fixtureRootPassword@127.0.0.1:27017/admin?directConnection=true"
    root = MongoClient(root_uri, serverSelectionTimeoutMS=1500)
    for attempt in range(45):
        try:
            root.admin.command("ping")
            if root.admin.command("hello").get("isreplicaset"):
                break
        except PyMongoError:
            pass
        time.sleep(1)
    root.admin.command("replSetInitiate", {"_id": "private", "members": [{"_id": 0, "host": "localhost:27017"}]})
    for attempt in range(30):
        if root.admin.command("hello").get("isWritablePrimary"):
            break
        time.sleep(1)
    else:
        pytest.fail("scratch replica did not elect primary")
    root.close()
    root = MongoClient(root_uri, serverSelectionTimeoutMS=1500)
    db = root.apollo_final
    for collection in ("products", "categories", "employees", "environments"):
        db.create_collection(collection)
    if os.getenv("APOLLO_TEST_PYTHON_IMAGE"):
        monkeypatch.syspath_prepend(str(h.Path(__file__).resolve().parents[2]/'backend'))
        monkeypatch.setenv("MONGO_URL","mongodb://127.0.0.1:1/")
        monkeypatch.setenv("DB_NAME","fixture")
        from lib.db import INDEXES
        for collection,indexes in INDEXES.items():
            db[collection].create_indexes(indexes)
    else:
        db.products.create_index("id", unique=True)
    db.environments.insert_many(destinations())
    original_env=e.signature(db.environments.find())
    db.command("createUser", "fixtureApp", pwd="fixtureAppPassword", roles=[{"role": "readWrite", "db": db.name}])
    uri = "mongodb://fixtureApp:fixtureAppPassword@127.0.0.1:27017/apollo_final?directConnection=true"
    with MongoClient(uri) as app:
        for cmd in ("listDatabases", "getCmdLineOpts"):
            options = {"authorizedDatabases": False} if cmd == "listDatabases" else {}
            with pytest.raises(OperationFailure) as exc:
                app.admin.command(cmd, **options)
            assert exc.value.code == 13
    process={"storage_verified":check_fixture_storage(),"version":root.admin.command("buildInfo")["version"],"git_version":None}
    root.admin.command("createRole","fixtureList",privileges=[{"resource":{"cluster":True},"actions":["listDatabases"]}],roles=[])
    root.admin.command("createUser","fixtureBackup",pwd="fixtureBackupPassword",roles=["fixtureList"])
    with MongoClient("mongodb://fixtureBackup:fixtureBackupPassword@127.0.0.1:27017/admin?directConnection=true") as backup:
        assert backup.admin.command("listDatabases",authorizedDatabases=False)["ok"]
        with pytest.raises(OperationFailure) as denied:
            backup.admin.command("getCmdLineOpts")
        assert denied.value.code==13
    def fixture_source(container, name):
        assert container=="apollo-menu-ci" and name==db.name
        yaml,_,_=h.yaml_module()
        return h.backup_uri(h.parse_config(yaml,b"uri: mongodb://fixtureBackup@127.0.0.1:27017/admin\npassword: fixtureBackupPassword"))
    monkeypatch.setattr(h,"backup_source",fixture_source)
    attestation=h.admin_proof({"Id":"apollo-menu-ci"},db.name,process)
    root.other_db.probe.insert_one({"test": True})
    with pytest.raises(RuntimeError, match="isolamento global"):
        h.admin_proof({"Id":"apollo-menu-ci"},db.name,process)
    root.drop_database("other_db")

    categories=[{"id":f"c{i}","name":f"cat {i}","station":"","sort":i} for i in range(11)]
    products=[dict(id=f"p{i}",name=f"produto {i}",description="",category_id=f"c{i%11}",
                   price=1,cost_price=0,code=f"CONSUMER-{i}",barcode="",image="photo" if i<117 else "",
                   sale_unit="un",stock_ingredient_id=None,channels=[],active=i<201,recipe=[],options=[],
                   station=station(i),print_ticket=i<53) for i in range(207)]
    plan=dict(scope="espeteria",format="apollo_consumer_lab_v1",documents=dict(products=products,categories=categories,environments=origins()))
    package=io.BytesIO()
    with zipfile.ZipFile(package,"w") as z:
        z.writestr("catalogo.json",json.dumps(dict(plan=plan,sha256=e.sha(e.canon(plan)))))
        z.writestr("detalhes.json",json.dumps({f"p{i}":dict(id_consumer=i,description="") for i in range(207)}))
    data=package.getvalue()
    def job(mode,baseline=None):
        class Stream(io.StringIO):
            def __init__(self,payload=b""):
                super().__init__()
                self.buffer=io.BytesIO(payload)
        out=Stream()
        with (
            patch.dict(os.environ,{"MONGO_URL":uri,"DB_NAME":db.name,"MENU_HASH":e.sha(data)}),
            patch.object(e.Path,"read_bytes",return_value=b'{"commit":"fixture"}'),
            patch("sys.stdin",Stream(data)), contextlib.redirect_stdout(out),
        ):
            e.invoke(mode,"fixture",[],baseline,"127.0.0.1",process,attestation)
        return out.buffer.getvalue() if mode=="backup" else json.loads(out.getvalue())

    assert job("audit")["state"]=="absent"
    preview=job("preview")
    assert preview["created"]==207 and db.products.count_documents({})==0
    archive=job("backup")
    def isolated(archive):
        image=os.environ['APOLLO_TEST_PYTHON_IMAGE']
        container=h.run('docker','run','--network','none','--rm','-d','--memory=1g',
                        '--tmpfs','/data/db:rw,size=1g','--tmpfs','/data/configdb:rw,size=64m',
                        '--entrypoint','/usr/bin/mongod','mongo@'+h.MONGO_ID,'--dbpath','/data/db',
                        '--bind_ip','127.0.0.1','--wiredTigerCacheSizeGB','0.25','--replSet','private').decode().strip()
        try:
            call=h.engine_call(h.Path(e.__file__).read_text(),'test','fixture',[],None,'127.0.0.1',process,attestation)
            return json.loads(h.run('docker','run','--rm','-i','--network','container:'+container,'--read-only',
                '--cap-drop=ALL','--security-opt=no-new-privileges','-e','MENU_HASH='+e.sha(data),
                '--entrypoint','python',image,'-c',call,input=str(len(archive)).encode()+b'\n'+archive+data))
        finally:
            h.run('docker','stop',container)
    if os.getenv('APOLLO_TEST_PYTHON_IMAGE'):
        trial=isolated(archive)
        assert trial['before']==preview['before'] and trial['created']==207
    e.restore(root.apollo_private_restore,archive)
    assert root.apollo_private_restore.products.index_information()==db.products.index_information()
    e.migrate(root.apollo_private_restore,data,[],preview["before"])
    e.migrate(root.apollo_private_restore,data,[],undo=True)
    root.drop_database("apollo_private_restore")
    assert job("apply",preview["before"])["created"]==207
    evidence=job("audit")
    assert (evidence["active"],evidence["inactive"],evidence["photos"],evidence["duplicates"])==(201,6,117,0)
    assert evidence["routing"]=={"cozinha":37,"bar":16,"no_print":154}
    assert evidence["preserved_environments"]==4
    for key,n in [("cozinha",37),("bar",16),("",154)]:
        assert db.products.count_documents({"station":key,"print_ticket":bool(key)})==n
    assert db.printers.count_documents({})==db.print_agents.count_documents({})==0
    assert e.signature(db.environments.find())==original_env
    assert job("apply")["replay"] is True
    assert job("audit")==evidence
    assert job("preview")["replay"] is True
    post=job("backup")
    if os.getenv('APOLLO_TEST_PYTHON_IMAGE'):
        restored=isolated(post)
        assert restored['replay'] and restored['after']==evidence['baseline']
    e.restore(root.apollo_private_restore,post)
    with patch.dict(os.environ,{"MENU_HASH":e.sha(data)}):
        assert e.audit_batch(root.apollo_private_restore,data)==evidence
    root.drop_database("apollo_private_restore")
    assert job("undo")["rollback"] and job("audit")["state"]=="reverted"
