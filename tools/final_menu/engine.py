"""Private catalog transaction. Executed by the isolated host runner."""
import sys, os, json, io, zipfile, hashlib, unicodedata, re, base64, time
from bson import BSON, ObjectId
from pymongo import MongoClient
from pymongo.read_concern import ReadConcern
from pymongo.write_concern import WriteConcern
from pathlib import Path

class GateError(ValueError):
    pass

def guard(ok, msg):
    if not ok: raise GateError(msg)

def sha(x):return hashlib.sha256(x).hexdigest()
def canon(o):return json.dumps(o,ensure_ascii=False,sort_keys=True,separators=(',',':'),allow_nan=False).encode()
def norm(s):return ' '.join(unicodedata.normalize('NFKC',s).casefold().split())
def signature(rows):return sha(''.join(sorted(sha(BSON.encode(r)) for r in rows)).encode())
def snapshot(db):
    data=io.BytesIO()
    with zipfile.ZipFile(data,'w',zipfile.ZIP_DEFLATED,allowZip64=True) as z:
        meta=[]
        for col in db.list_collections():
            name=col['name']
            guard(col['type']=='collection' and not name.startswith('system.') and not col['options'].get('capped'),'unsupported collection')
            meta.append(dict(name=name,options=col['options'],indexes=list(db[name].list_indexes())))
        with db.client.start_session(snapshot=True) as s:
            for i,m in enumerate(meta):
                docs=list(db[m['name']].find({},session=s))
                m['signature']=signature(docs)
                z.writestr(str(i),b''.join(BSON.encode(x) for x in docs))
        z.writestr('meta',BSON.encode({'collections':meta}))
    return data.getvalue()

def restore(db,backup):
    import bson
    guard(db.name=='apollo_private_restore' and not db.list_collection_names(),'restore only empty scratch')
    with zipfile.ZipFile(io.BytesIO(backup)) as z:
        for i,m in enumerate(BSON(z.read('meta')).decode()['collections']):
            name=m['name']
            col=db.create_collection(name,**m['options'])
            docs=bson.decode_all(z.read(str(i)))
            if docs: col.insert_many(docs)
            indexes=[{k:v for k,v in x.items() if k not in ('ns','v')} for x in m['indexes'] if x['name']!='_id_']
            if indexes:db.command('createIndexes',name,indexes=indexes)
            guard(signature(col.find())==m['signature'] and len(list(col.list_indexes()))==len(m['indexes']),'restore mismatch')

def catalog_plan(zdata):
    with zipfile.ZipFile(io.BytesIO(zdata)) as z:
        w=json.loads(z.read('catalogo.json'));extra=json.loads(z.read('detalhes.json'))
    plan=w['plan']; docs=plan['documents']
    guard(w['sha256']==sha(canon(plan)) and plan['scope']=='espeteria' and plan['format']=='apollo_consumer_lab_v1','plan mismatch')
    guard(set(docs)=={'products','categories','environments'} and len(extra)==len(docs['products']),'shape')
    fields=set('id name description category_id price cost_price code barcode image sale_unit stock_ingredient_id channels active recipe options station print_ticket'.split())
    for p in docs['products']:
        e=extra[p['id']]
        guard(set(p)==fields and p['code']=='CONSUMER-'+str(e['id_consumer']) and not p['recipe'] and not p['options'] and not p['stock_ingredient_id'] and 'combo' not in norm(p['name']) and (not p['active'] or p['price']>0),'invalid product')
        guard(isinstance(e['description'],str) and len(e['description'])<=4000,'description')
    for c in docs['categories']:
        guard(set(c)=={'name','id','station','sort'} and not c['station'],'category')
    guard(len(docs['environments'])==2,'station count')
    verify_counts(docs['products'],docs['categories'])
    return docs,extra

def verify_counts(products,categories):
    guard((len(products),sum(p.get('active') is True for p in products),
           sum(p.get('active') is False for p in products),sum(bool(p.get('image')) for p in products),
           len(categories))==(207,201,6,117,11),'catalog counts')
    for rows,fields in ((products,('id','name','code')),(categories,('id','name'))):
        for field in fields:
            keys=[norm(row[field]) for row in rows]
            guard(all(keys) and len(set(keys))==len(keys),'duplicate catalog field')

# Authorized Final destinations. The other two environments are preserved, never routed.
ENVIRONMENT_IDS={
    'cozinha':'3bbbc0e3-6be8-4546-a943-b822d6c1c867',
    'bar':'c55169ad-6ff4-4859-bc45-e52c4a34e3d2',
    'churrasqueira':'f70f0226-16cc-46b5-9155-35d86d99c693',
    'forno':'78d77ca0-aa75-45a1-9d87-3a28e9fc42c0',
}
ROUTE={'consumer-espeteria-1':'cozinha','consumer-espeteria-2':'bar','':''}
COUNTS={'cozinha':37,'bar':16,'no_print':154}


def environments(rows):
    env={r['key']:r for r in rows}
    guard(len(rows)==len(env) and {k:r.get('id') for k,r in env.items()}==ENVIRONMENT_IDS,
          'station identity or duplicate')
    guard(all(r.get('auto_print') is True for r in rows),'station auto print drift')
    for key,name in [('cozinha','Cozinha quente'),('bar','Bar / Bebidas')]:
        guard(norm(env[key]['name'])==norm(name),'station name drift')
    return env


def routing(source,actual,categories):
    expected={}
    for p in source:
        key=p['station']
        guard(key in ROUTE and p['print_ticket'] is bool(key),'source print route mismatch')
        expected[p['id']]=ROUTE[key]
    guard(len(expected)==len(source)==len(actual)==207 and {p['id'] for p in actual}==set(expected),
          'route identity mismatch')
    cats={c['id']:c for c in categories}
    guard(len(cats)==len(categories),'duplicate category identity')
    counts=dict.fromkeys(COUNTS,0)
    for p in actual:
        key=expected[p['id']]
        guard(p.get('station')==key and p.get('print_ticket') is bool(key),'product print route mismatch')
        guard(p['category_id'] in cats,'missing route category')
        # 96b41ee build_items -> create_ticket. KDS fallback is independent of print eligibility.
        ticket=key or cats[p['category_id']].get('station','cozinha') or 'cozinha'
        if key:
            guard(ticket==key,'ticket route drift')
        else:
            guard(ticket=='cozinha' and p['print_ticket'] is False,'unexpected fallback')
        counts[key or 'no_print']+=1
    guard(counts==COUNTS,'production routing totals')
    return counts


def migrate(db,zdata,seed,baseline=None,undo=False,preview=False):
    docs,extra=catalog_plan(zdata)
    token=sha(zdata)
    tables=['categories','products','environments']
    def txn(session):
        def read():return {k:list(db[k].find({},session=session)) for k in tables}
        def sig(rows):return {k:signature(rows[k]) for k in tables}
        rows=read(); before=sig(rows)
        if baseline:guard(baseline==before,'catalog changed since simulation')
        journal=db['apollo_catalog_checkpoints']
        prior=journal.find_one({'_id':token},session=session)
        if undo:
            guard(prior and prior['state']=='applied' and prior['after']==before,'rollback conflict')
            for name in db.list_collection_names():
                if name in tables:continue
                guard(name in prior['other'] or name=='apollo_catalog_checkpoints','new collection')
                if name!='apollo_catalog_checkpoints':
                    guard(signature(db[name].find({},session=session))==prior['other'][name],'other collections changed')
            for k in ('products','categories'):
                for change in prior['updates'][k]:
                    db[k].replace_one({'_id':change['_id']},change,session=session)
                for identity in prior['added'][k]:
                    db[k].delete_one({'_id':identity},session=session)
            guard(sig(read())==prior['before'],'undo verification')
            journal.update_one({'_id':token},{'$set':{'state':'reverted'}},session=session)
            return {'rollback':True}
        env=environments(rows['environments'])
        if prior and prior['state']=='applied':
            guard(prior['after']==before,'catalog drift')
            ids={p['id'] for p in docs['products']}
            counts=routing(docs['products'],[p for p in rows['products'] if p['id'] in ids],rows['categories'])
            guard(before['environments']==prior['before']['environments'],'environment drift')
            return {'routing':counts,'created':0,'replay':True,'before':before,'after':before}
        updates={'categories':[],'products':[]};added={'categories':[],'products':[]}
        def add(k,doc):
            r=dict(doc)
            if preview:r['_id']=ObjectId()
            else:db[k].insert_one(r,session=session)
            added[k].append(r['_id']);rows[k].append(r)
        def update(k,r,patch):
            updates[k].append(dict(r))
            if not preview:
                guard(db[k].update_one({'_id':r['_id']},{'$set':patch},session=session).matched_count==1,'write conflict')
            r.update(patch)
        cmap={}
        for cat in docs['categories']:
            hits=[x for x in rows['categories'] if x['id']==cat['id'] or norm(x['name'])==norm(cat['name'])]
            guard(len(hits)<=1 and (not hits or norm(hits[0]['name'])==norm(cat['name'])),'category conflict')
            if not hits:add('categories',cat)
            cmap[cat['id']]=hits[0]['id'] if hits else cat['id']
        catnames={r['id']:r['name'] for r in rows['categories']}
        for r in rows['products']:
            if r.get('active',True) and any([r['name'],catnames.get(r['category_id']),r['price'],r.get('code'),r.get('description')]==[n,cat,price,code,desc] for n,cat,price,code,img,desc in seed) and str(r.get('image','')).startswith('https://images.unsplash.com/') and r.get('recipe'):
                update('products',r,{'active':False,'name':'[DEMO '+r['code']+'] '+r['name']})
        demos=len(updates['products'])
        def keys(p):return {norm(v) for v in (p.get('code'),p.get('barcode')) if v}
        verified={}
        for src in docs['products']:
            p=dict(src);p['category_id']=cmap[p['category_id']];guard(p['station'] in ROUTE,'unknown source station')
            p['station']=ROUTE[p['station']]
            p['description']=extra[p['id']]['description']
            guard(bool(p['station'])==p['print_ticket'],'route mismatch')
            hits=[r for r in rows['products'] if r['id']==p['id'] or norm(r['name'])==norm(p['name']) or keys(r)&keys(p)]
            if not hits:add('products',p)
            else:
                guard(len(hits)==1 and hits[0]['id']==p['id'] and hits[0].get('code')==p['code'],'product conflict')
                r=hits[0]
                for k in ['recipe','stock_ingredient_id','options','cost_price','barcode','description','image']:
                    if r.get(k) and (k in ('recipe','stock_ingredient_id','options','cost_price') or not p[k]):p[k]=r[k]
                patch={k:v for k,v in p.items() if r.get(k)!=v}
                if patch:update('products',r,patch)
            verified[p['id']]=p
        result=rows if preview else read()
        after=sig(result)
        guard(after==sig(rows) and len(verified)==len(docs['products']),'readback mismatch')
        for r in result['products']:
            if r['id'] in verified:guard(all(r[k]==v for k,v in verified[r['id']].items()),'product mismatch')
        guard(before['environments']==after['environments'],'environment mutation')
        counts=routing(docs['products'],[r for r in result['products'] if r['id'] in verified],result['categories'])
        verify_counts([r for r in result['products'] if r['id'] in verified],
                      [r for r in result['categories'] if r['id'] in set(cmap.values())])
        if not preview:
            other={k:signature(db[k].find({},session=session)) for k in db.list_collection_names() if k not in tables+['apollo_catalog_checkpoints']}
            journal.replace_one({'_id':token},dict(_id=token,state='applied',before=before,after=after,added=added,updates=updates,other=other,committed_at=time.time()),upsert=True,session=session)
        return dict(routing=counts,before=before,after=after,created=len(added['products']),categories=len(added['categories']),demo=demos,updated=len(updates['products'])-demos,auto_print={k:env[k].get('auto_print') for k in ['cozinha','bar']})
    if preview:
        with db.client.start_session(snapshot=True) as s:return txn(s)
    with db.client.start_session() as s:
        report=s.with_transaction(txn,read_concern=ReadConcern('snapshot'),write_concern=WriteConcern('majority'))
    if not undo:guard({k:signature(db[k].find()) for k in tables}==report['after'],'postcommit drift')
    return report

def audit_batch(db,data):
    guard(sha(data)==os.environ['MENU_HASH'],'hash')
    docs,_=catalog_plan(data)
    products=docs['products']
    guard((len(products),sum(bool(x['image']) for x in products),len(docs['categories']),len(docs['environments']))==(207,117,11,2),'counts')
    ids=[p['id'] for p in products]
    codes=[p['code'] for p in products]
    guard(len(set(ids))==len(set(codes))==207,'duplicate source')
    with db.client.start_session(snapshot=True) as session:
        rows={k:list(db[k].find({},session=session)) for k in ('products','categories','environments')}
        environments(rows['environments'])
        baseline={k:signature(v) for k,v in rows.items()}
        prior=db.apollo_catalog_checkpoints.find_one({'_id':sha(data)},session=session)
        state=prior['state'] if prior else 'absent'
        guard(state in ('absent','reverted','applied'),'journal unknown')
        ids,codes=set(ids),set(codes)
        categories={c['id'] for c in docs['categories']}
        matched=[p for p in rows['products'] if p.get('id') in ids]
        hits=sum(p.get('id') in ids or p.get('code') in codes or p.get('barcode') in codes for p in rows['products'])
        cats=sum(c.get('id') in categories for c in rows['categories'])
        if state=='applied':
            guard(hits==207 and prior['after']==baseline,'catalog drift')
            guard({p['id'] for p in matched}==ids,'catalog identity')
            names={norm(c['name']) for c in docs['categories']}
            actual=[c for c in rows['categories'] if norm(c['name']) in names]
            verify_counts(matched,actual)
            cats=len(actual)
            guard(all(p['category_id'] in {c['id'] for c in actual} for p in matched),'category drift')
            guard(prior['before']['environments']==baseline['environments'],'environment drift')
            counts=routing(products,matched,rows['categories'])
        elif hits or cats:
            last=db.apollo_catalog_checkpoints.find_one({'state':'applied','after.products':baseline['products']},session=session)
            guard(last and last['after']==baseline,'partial import or untracked collision')
            state='tracked predecessor'
    report=dict(state=state,products=hits,categories=cats,baseline=baseline)
    if state=='applied':
        report.update(routing=counts,preserved_environments=len(rows['environments']),active=201,inactive=6,photos=117,batch_categories=11,stations=2,duplicates=0,
                      combos='deferred',committed_at=prior.get('committed_at'))
    return report

def verify_privileges(client,db,collections,mode):
    info=client.admin.command('connectionStatus',showPrivileges=True)['authInfo']
    guard(bool(info['authenticatedUsers']),'application connection unauthenticated')
    privileges=info['authenticatedUserPrivileges']
    def permitted(collection,action):
        for privilege in privileges:
            target=privilege['resource']
            if target.get('anyResource') or (target.get('db') in ('',db.name)
                    and target.get('collection') in ('',collection)):
                if action in privilege['actions'] or 'anyAction' in privilege['actions']:return True
        return False
    needed=[('', 'listCollections')]
    needed.extend((c,'find') for c in set(collections)|{'apollo_catalog_checkpoints'})
    needed.extend((c,'listIndexes') for c in collections)
    if mode in ('preview','apply','undo'):
        needed.extend((c,a) for c in ('products','categories') for a in ('insert','update','remove'))
        needed.extend(('apollo_catalog_checkpoints',a) for a in ('insert','update'))
        if 'apollo_catalog_checkpoints' not in collections:
            needed.append(('apollo_catalog_checkpoints','createCollection'))
    missing=sorted({a for c,a in needed if not permitted(c,a)})
    guard(not missing,'application missing actions: '+','.join(missing))

def invoke(mode,expected,seed,baseline,peer,provenance=None,admin_attestation=None):
    import socket,time
    if mode=='test':
        uri='mongodb://127.0.0.1:27017/?directConnection=true'
        client=MongoClient(uri,serverSelectionTimeoutMS=20000)
        client.admin.command('replSetInitiate',{'_id':'private','members':[{'_id':0,'host':'127.0.0.1:27017'}]})
        for _ in range(60):
            if client.admin.command('hello').get('isWritablePrimary'):break
            time.sleep(.5)
        else:
            raise GateError('scratch replica did not elect primary')
        client.close()
        client=MongoClient(uri,serverSelectionTimeoutMS=20000)
        db=client.apollo_private_restore
        count=int(sys.stdin.buffer.readline())
        restore(db,sys.stdin.buffer.read(count))
    else:
        from pymongo.uri_parser import parse_uri
        guard(json.loads(Path('/app/web/build-integrity.json').read_bytes())['commit']==expected,'build')
        if mode=='monitor':
            monitor();return
        uri=os.environ['MONGO_URL']; name=os.environ['DB_NAME']
        guard(re.fullmatch(r'apollo_[a-z0-9_]*(lab|final|homolog)[a-z0-9_]*',name) and 'prod' not in name,'database')
        parsed=parse_uri(uri)
        guard(len(parsed['nodelist'])==1 and parsed['database'] in (None,name,'admin'),'uri')
        h,port=parsed['nodelist'][0]
        guard(port==27017 and {x[4][0] for x in socket.getaddrinfo(h,port,type=socket.SOCK_STREAM)}=={peer},'mongo identity')
        client=MongoClient(uri,directConnection=True,serverSelectionTimeoutMS=7000)
        db=client[name];info=client.admin.command('hello')
        guard(info.get('isWritablePrimary') and info.get('setName') and len(info.get('hosts',[]))==1,'replica')
        guard(admin_attestation and admin_attestation.get('database')==name
              and admin_attestation.get('dbpath')=='/data/db' and admin_attestation.get('replica')==info['setName'],
              'separate administrator proof missing or inconsistent')
        collections=set(db.list_collection_names())
        guard({'categories','products','environments','employees'}<=collections,'required collections missing')
        if provenance:
            build=client.admin.command('buildInfo')
            guard(build.get('version')==provenance['version'] and (
                  not provenance['git_version'] or build.get('gitVersion')==provenance['git_version']),
                  'process and database build differ')
        verify_privileges(client,db,collections,mode)
        if mode=='audit':
            print(json.dumps(audit_batch(db,sys.stdin.buffer.read())));return
        if mode=='preview':
            for col in db.list_collections():
                guard(col['type']=='collection' and not col['name'].startswith('system.')
                      and not col['options'].get('capped'),'unsupported collection')
                list(db[col['name']].list_indexes())
            report=migrate(db,sys.stdin.buffer.read(),seed,preview=True)
            guard(report.get('replay') or report.get('auto_print')=={'cozinha':True,'bar':True},'automatic printing inactive')
            print(json.dumps(report));return
        if mode=='backup':
            sys.stdout.buffer.write(snapshot(db));return
    data=sys.stdin.buffer.read()
    guard(sha(data)==os.environ['MENU_HASH'],'hash')
    report=migrate(db,data,seed,baseline,undo=mode=='undo')
    if mode=='test':
        guard(migrate(db,data,seed).get('replay'),'replay')
        if not report.get('replay'):migrate(db,data,seed,undo=True)
    print(json.dumps(report))

def monitor():
    import datetime as dt
    path=os.environ.get('APOLLO_CLOUD_BACKUP_STATUS_FILE')
    if not path:
        print(json.dumps({'monitor':'unavailable'}));return
    path=Path(path).resolve()
    guard(Path('/backup-monitor') in path.parents,'monitor outside backup mount')
    history=json.loads(path.read_bytes())
    verified=[v for v in history if v.get('status')=='verified' and re.fullmatch('[a-fA-F0-9]{64}',v.get('sha256') or '')]
    def timestamp(value):
        result=dt.datetime.fromisoformat(value.replace('Z','+00:00'))
        guard(result.tzinfo is not None,'backup timestamp missing offset')
        return result.timestamp()
    by_time={timestamp(v['at']):v for v in verified}
    points=sorted(by_time,reverse=True)[:3]
    guard(len(points)==3 and 0<=time.time()-points[0]<=900 and all(0<a-b<=900 for a,b in zip(points,points[1:])),'backup outside rpo')
    newest=by_time[points[0]]
    if newest.get('started_at'):
        started=timestamp(newest['started_at'])
    else:
        match=re.search(r'(?:^|[-_])([0-9]{8}T[0-9]{6}Z)(?:[-_.]|$)',newest.get('name',''))
        guard(match,'backup capture timestamp unavailable')
        started=dt.datetime.strptime(match[1],'%Y%m%dT%H%M%SZ').replace(tzinfo=dt.timezone.utc).timestamp()
    guard(0<started<=points[0],'backup capture timestamp invalid')
    print(json.dumps({'monitor':'verified','latest':points[0],'capture':started,'sha256':newest['sha256'],
                      'gap_seconds':[round(a-b,2) for a,b in zip(points,points[1:])]}))
