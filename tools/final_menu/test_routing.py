import asyncio
import json
from pathlib import Path
from types import SimpleNamespace
from unittest.mock import AsyncMock, MagicMock
import subprocess

import pytest
import engine as e
from route_fixture import destinations, station


def batch():
    source=[dict(id=str(i),station=station(i),print_ticket=i<53,category_id='cat',
                 name=f'Item-{i:03d}',price=1,active=True) for i in range(207)]
    mapped=[dict(p,station=e.ROUTE[p['station']]) for p in source]
    return source,mapped,[dict(id='cat',station='')]


def test_four_preserved():
    rows=destinations()[::-1]
    before=e.signature(rows)
    assert set(e.environments(rows))=={'cozinha','bar','churrasqueira','forno'}
    assert e.signature(rows)==before


@pytest.mark.parametrize('change',['id','key','auto_print','missing','duplicate','name'])
def test_reject_environment_drift(change):
    rows=destinations()
    if change=='missing': rows.pop(2)
    elif change=='duplicate': rows.append(rows[1].copy())
    elif change=='auto_print': rows[2][change]=False
    else: rows[0][change]='invalid'
    with pytest.raises(e.GateError):
        e.environments(rows)


@pytest.mark.parametrize('change',['agent','flag','missing','numeric','extra','swap','source','category'])
def test_reject_wrong_routing(change):
    source,actual,cats=batch()
    if change=='agent': actual[100]['station']='cozinha'
    if change=='flag': actual[100]['print_ticket']=True
    if change=='missing': del actual[100]['print_ticket']
    if change=='numeric': actual[100]['print_ticket']=0
    if change=='extra': actual[0]['station']='forno'
    if change=='swap': actual[0]['station'],actual[37]['station']='bar','cozinha'
    if change=='source': source[0]['station']='unknown'
    if change=='category': cats[0]['station']='forno'
    with pytest.raises(e.GateError):
        e.routing(source,actual,cats)


def test_application_print_paths(monkeypatch):
    # Real application methods with memory-only model data. No live terminal.
    root=Path(__file__).resolve().parents[2]
    monkeypatch.syspath_prepend(str(root/'backend'))
    monkeypatch.setenv('MONGO_URL','mongodb://127.0.0.1:1/')
    monkeypatch.setenv('DB_NAME','fixture')
    from lib import orders
    from routers import print_agents as agent, production
    from fastapi import Response
    db=MagicMock()
    for module in (orders,agent,production):
        monkeypatch.setattr(module,'db',db)
    source,actual,cats=batch()
    assert e.routing(source,actual,cats)==dict(cozinha=37,bar=16,no_print=154)
    for collection,rows in [('categories',cats),('products',actual),('ingredients',[])]:
        getattr(db,collection).find.return_value.to_list=AsyncMock(return_value=rows)
    db.kitchen_tickets.insert_many=AsyncMock()
    db.print_agents.distinct=AsyncMock(return_value=[])
    db.kitchen_tickets.find.return_value.sort.return_value.to_list=AsyncMock(return_value=[])
    db.print_agents.update_one=AsyncMock(return_value=SimpleNamespace(matched_count=1))
    db.printers.find_one=AsyncMock(return_value=dict(device_name='mock'))
    db.environments.find_one=AsyncMock(return_value=dict(name='mock'))
    monkeypatch.setattr(agent,'reserve_print',AsyncMock(return_value=SimpleNamespace(id='mock')))

    async def simulate():
        items=await orders.build_items([orders.OrderItemIn(product_id=p['id'],qty=1) for p in actual])
        await orders.create_ticket(dict(id='mock',number=1,source='pdv'),items)
        tickets=db.kitchen_tickets.insert_many.call_args.args[0]
        assert len(tickets)==2
        await production.print_queue('cozinha,bar')
        clauses=db.kitchen_tickets.find.call_args.args[0]['$or']
        for ticket in tickets:
            key=ticket['items'][0]['station']
            assert len(ticket['items'])=={'cozinha':191,'bar':16}[key]
            db.kitchen_tickets.find_one=AsyncMock(return_value=ticket)
            terminal=dict(station=key,id='mock',printer_id='mock',created_at=orders.now())
            job=await agent.next_job(agent.AgentPoll(queue='mock'),Response(),terminal)
            match={'$elemMatch':{'station':key,'print_ticket':{'$ne':False}}}
            assert db.kitchen_tickets.find_one.call_args.args[0]['items']==match
            assert any(clause['items']==match for clause in clauses)
            expected=[p['name'] for p in actual if p['station']==key]
            assert job['lines'][3:]==['1x '+name for name in expected]
            # Run the candidate's actual HTML renderer, excluding desktop I/O.
            code=(root/'frontend/src/lib/printTicket.ts').read_text()
            code=code[code.index('const esc'):code.index('/** Desktop app')]
            code+='\nconst t=JSON.parse(process.argv[1]);console.log(ticketHtml(t,t.items[0].station,"fixture"));'
            html=subprocess.check_output(['node','--experimental-strip-types','--input-type=module-typescript','-e',
                                          code,json.dumps(ticket,default=str)],text=True)
            assert [p['name'] for p in actual if p['name'] in html]==expected
    asyncio.run(simulate())
