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


def test_real_limited_account_with_separate_admin():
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
    db.products.create_index("id", unique=True)
    db.environments.insert_many([{"key": k, "name": k, "auto_print": True} for k in ("cozinha", "bar")])
    db.command("createUser", "fixtureApp", pwd="fixtureAppPassword", roles=[{"role": "readWrite", "db": db.name}])
    uri = "mongodb://fixtureApp:fixtureAppPassword@127.0.0.1:27017/apollo_final?directConnection=true"
    with MongoClient(uri) as app:
        for cmd in ("listDatabases", "getCmdLineOpts"):
            options = {"authorizedDatabases": False} if cmd == "listDatabases" else {}
            with pytest.raises(OperationFailure) as exc:
                app.admin.command(cmd, **options)
            assert exc.value.code == 13
    process={"version":root.admin.command("buildInfo")["version"],"git_version":None}
    attestation=h.admin_proof({"Id":"apollo-menu-ci"},db.name,process)
    root.other_db.probe.insert_one({"test": True})
    with pytest.raises(RuntimeError, match="isolamento global"):
        h.admin_proof({"Id":"apollo-menu-ci"},db.name,process)
    root.drop_database("other_db")

    categories=[{"id":f"c{i}","name":f"cat {i}","station":"","sort":i} for i in range(11)]
    products=[dict(id=f"p{i}",name=f"produto {i}",description="",category_id=f"c{i%11}",
                   price=1,cost_price=0,code=f"CONSUMER-{i}",barcode="",image="photo" if i<117 else "",
                   sale_unit="un",stock_ingredient_id=None,channels=[],active=i<201,recipe=[],options=[],
                   station="consumer-espeteria-1",print_ticket=True) for i in range(207)]
    plan=dict(scope="espeteria",format="apollo_consumer_lab_v1",documents=dict(products=products,categories=categories,environments=[{},{}]))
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
    e.restore(root.apollo_private_restore,archive)
    assert root.apollo_private_restore.products.index_information()==db.products.index_information()
    e.migrate(root.apollo_private_restore,data,[],preview["before"])
    e.migrate(root.apollo_private_restore,data,[],undo=True)
    root.drop_database("apollo_private_restore")
    assert job("apply",preview["before"])["created"]==207
    evidence=job("audit")
    assert (evidence["active"],evidence["inactive"],evidence["photos"],evidence["duplicates"])==(201,6,117,0)
    assert job("apply")["replay"] is True
    assert job("undo")["rollback"] and job("audit")["state"]=="reverted"
