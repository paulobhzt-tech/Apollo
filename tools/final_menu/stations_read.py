"""Read only. Run inside Final app, using its existing connection."""
from collections import Counter
import json
import os
from pathlib import Path
import socket
import sys
import unicodedata

from pymongo import MongoClient
from pymongo.uri_parser import parse_uri


def check(ok):
    if not ok:
        raise ValueError('inconsistent Final identity')


def norm(value):
    return ' '.join(unicodedata.normalize('NFKC', value or '').casefold().split())


def fields(row, names):
    return {k: row.get(k) for k in names.split()
            if row.get(k) is None or type(row[k]) in (str, bool, int)}


def inventory(db, source):
    with db.client.start_session(snapshot=True) as session:
        collections = set(db.list_collection_names())

        def rows(name, keys):
            if name not in collections:
                return []
            projection = {key: 1 for key in keys.split()}
            projection['_id'] = 0
            return list(db[name].find({}, projection, session=session, max_time_ms=15000))

        check({'environments', 'products', 'categories'} <= collections)
        env_keys = 'id key name active enabled status auto_print sort kds_enabled'
        envs = [fields(r, env_keys) for r in rows('environments', env_keys)]
        printer_keys = 'id purpose active paper copies'
        printers = [dict(fields(r, printer_keys), queue_configured=bool((r.get('device_name') or '').strip()))
                    for r in rows('printers', printer_keys+' device_name')]
        agent_keys = 'id station printer_id active'
        agents = [fields(r, agent_keys) for r in rows('print_agents', agent_keys)]
        products = rows('products', 'id name category_id station print_ticket active code barcode')
        categories = rows('categories', 'id name station')
        cats = {c['id']: c.get('station') for c in categories}
        routes = Counter((p.get('station') or cats.get(p.get('category_id')) or 'cozinha',
                          p.get('active', True), p.get('print_ticket', True)) for p in products)
        kds = []
        if 'kitchen_tickets' in collections:
            kds = list(db.kitchen_tickets.aggregate([
                {'$unwind': '$items'},
                {'$group': {'_id': '$items.station', 'items': {'$sum': 1},
                            'pending': {'$sum': {'$cond': [{'$in': ['$status', ['novo', 'preparo']]}, 1, 0]}}}},
                {'$project': {'_id': 0, 'station': '$_id', 'items': 1, 'pending': 1}}
            ], session=session, maxTimeMS=20000))
    counts = Counter(cats.values())
    for env in envs:
        key = env['key']
        env['categories'] = counts[key]
        env['printer_ids'] = [p['id'] for p in printers if p['purpose'] == key]
        env['agent_ids'] = [a['id'] for a in agents if a['station'] == key]
    report = dict(environments=envs, printers=printers, print_agents=agents, kds_history=kds,
                  available=sorted(collections & {'kitchen_tickets','print_agents','printers'}),
                  product_routes=[dict(station=k, active=a, print_ticket=t, count=n)
                                  for (k,a,t),n in routes.items()],
                  duplicate_keys=len(envs)-len({e['key'] for e in envs}))
    if source:
        def codes(p):
            return {norm(p[k]) for k in ('code','barcode') if p.get(k)}
        conflicts = Counter()
        for p in source['products']:
            matches = [r for r in products if r.get('id') == p['id'] or
                       norm(r.get('name')) == norm(p['name']) or codes(p) & codes(r)]
            if matches and (len(matches) != 1 or matches[0].get('id') != p['id']
                            or matches[0].get('code') != p['code']):
                conflicts['product_candidates'] += 1
        for c in source['categories']:
            matches = [r for r in categories if r['id'] == c['id'] or norm(r['name']) == norm(c['name'])]
            if len(matches)>1 or (matches and norm(matches[0]['name']) != norm(c['name'])):
                conflicts['category_candidates'] += 1
        report['possible_collisions_before_demo_handling'] = dict(conflicts)
    return report


def main():
    request = json.load(sys.stdin)
    check(json.loads(Path('/app/web/build-integrity.json').read_bytes())['commit']==request['commit'])
    uri = os.environ['MONGO_URL']
    admin = request['admin']
    check(os.environ['DB_NAME']==admin['database'])
    parsed = parse_uri(uri)
    check(len(parsed['nodelist'])==1 and parsed['database'] in (None, admin['database'], 'admin'))
    host,port = parsed['nodelist'][0]
    check(port==27017 and {r[4][0] for r in socket.getaddrinfo(host,port,type=socket.SOCK_STREAM)}=={request['peer']})
    with MongoClient(uri,directConnection=True,serverSelectionTimeoutMS=7000) as client:
        info = client.admin.command('hello')
        check(info.get('setName')==admin['replica'] and info.get('isWritablePrimary') and len(info['hosts'])==1)
        check(client.admin.command('connectionStatus')['authInfo']['authenticatedUsers'])
        print(json.dumps(inventory(client[admin['database']],request['source']),ensure_ascii=True))


if __name__ == '__main__':
    main()
