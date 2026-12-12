import ast
import json
from pathlib import Path

import collect_stations as c
import stations_read as r


def test_worker_calls_only_read_operations():
    tree=ast.parse(Path(r.__file__).read_text())
    methods={n.func.attr for n in ast.walk(tree) if isinstance(n,ast.Call) and isinstance(n.func,ast.Attribute)}
    assert not methods & {'insert_one','delete_one','update_one','replace_one','bulk_write','insert_many',
                          'delete_many','update_many','drop','create_index','create_collection'}
    commands=[n.args[0].value for n in ast.walk(tree) if isinstance(n,ast.Call)
              and isinstance(n.func,ast.Attribute) and n.func.attr=='command']
    assert sorted(commands)==['connectionStatus','hello']
    assert not {'$out','$merge'} & {n.value for n in ast.walk(tree) if isinstance(n,ast.Constant)}


def test_source_summary():
    docs={'environments':[dict(key='A',name='setor',token='omit')], 'categories':[],
          'products':[dict(station='A',print_ticket=True,active=True,image='omit',name='omit')]}
    public,internal=c.summarize(docs)
    assert public['station_counts']=={'A':1} and public['photos']==1
    assert 'omit' not in json.dumps(public)
    assert 'image' not in internal['products'][0]
    assert c.summarize(None)==({'cache_verified':False},None)
