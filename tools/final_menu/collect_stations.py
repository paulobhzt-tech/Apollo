"""Receive pinned host helpers and read-only worker as two base64 lines."""
import base64
import contextlib
import hashlib
import io
import json
from pathlib import Path
import stat
import sys
import zipfile

COMMIT = '96b41ee8acfc375abadafba946e6bb1e3b60b71a'
CACHE = '63cad7a62d48ca7490bb550eb120a648784d654df14705eeda5facd30753c97e'


def cached_source():
    for folder in Path('/var/tmp').glob('apollo-menu.??????????'):
        try:
            meta = folder.lstat()
            if not stat.S_ISDIR(meta.st_mode) or meta.st_uid or stat.S_IMODE(meta.st_mode)!=0o700:
                continue
            path = folder/'dados.zip'
            meta = path.lstat()
            if not stat.S_ISREG(meta.st_mode) or meta.st_size>24576000:
                continue
            raw = path.read_bytes()
            if hashlib.sha256(raw).hexdigest()!=CACHE:
                continue
            with zipfile.ZipFile(io.BytesIO(raw)) as z:
                docs = json.loads(z.read('catalogo.json'))['plan']['documents']
            return docs
        except OSError:
            continue


def summarize(docs):
    if not docs:
        return {'cache_verified':False}, None
    def select(rows, keys):
        return [{k:r[k] for k in keys.split() if k in r and type(r[k]) in (str,bool,int)} for r in rows]
    products = docs['products']
    result = {'cache_verified':True, 'products':len(products), 'photos':sum(bool(p.get('image')) for p in products),
              'categories':len(docs['categories']), 'active':sum(p.get('active') is True for p in products),
              'inactive':sum(p.get('active') is False for p in products),
              'environments':select(docs['environments'],'id key name auto_print sort active'),
              'route_mismatches':sum(bool(p['station'])!=p['print_ticket'] for p in products),
              'station_counts':{k:sum(p['station']==k for p in products) for k in sorted({p['station'] for p in products})}}
    return result, dict(products=select(products,'id code barcode name'), categories=select(docs['categories'],'id name'))


def main():
    phase = 'payload'
    try:
        helper,worker = [base64.b64decode(sys.stdin.buffer.readline().strip(),validate=True) for _ in range(2)]
        h = dict(__name__='station_helpers',host='final.apollo-pdv.com',expected=COMMIT)
        # Exclude the entire importer entry point.
        exec(compile(helper.split(b'\ndef main():',1)[0],'<identity>','exec'),h)
        with contextlib.redirect_stdout(io.StringIO()):
            phase = 'identidade Final'
            app,mongo,peer,identity = h['identify']()
            phase = 'isolamento global'
            admin = h['admin_proof'](mongo,h['env'](app)['DB_NAME'],identity[-1])
        phase = 'cache'
        summary,source = summarize(cached_source())
        phase = 'leitura Mongo'
        request = dict(admin=admin, commit=COMMIT, peer=peer, source=source)
        out = h['run']('docker','exec','-i',app['Id'],'python','-B','-c',worker.decode(),
                       input=json.dumps(request).encode())
        print('SETORES_FINAL '+json.dumps(dict(source=summary,final=json.loads(out)),ensure_ascii=True))
    except Exception as exc:
        raise SystemExit('Coleta bloqueada em '+phase+' ('+type(exc).__name__+')') from None


if __name__=='__main__':
    main()
