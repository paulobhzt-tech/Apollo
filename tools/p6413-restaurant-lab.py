"""Six-operator HTTP drill. Seed a new loopback-only disposable database before use."""
import asyncio
import json
import os
import ssl
from contextlib import AsyncExitStack
from pathlib import Path
from uuid import uuid4
from urllib.parse import urlsplit

import httpx
import pyotp
from pymongo import MongoClient

name = os.environ["DB_NAME"]
assert os.environ["APOLLO_DISPOSABLE_TESTS"] == "1"
assert name.startswith("apollo_p40_browser_p6413_restaurant_")
assert urlsplit(os.environ["MONGO_URL"]).hostname == "127.0.0.1"
db = MongoClient(os.environ["MONGO_URL"])[name]
origin = f"https://127.0.0.1:{int(os.environ['APOLLO_LOAD_PORT'])}"
tls = ssl.create_default_context(cafile=os.environ["APOLLO_TEST_CA_PATH"])


async def call(client, path, payload=None, reference=None):
    headers = {"Idempotency-Key": reference} if reference else {}
    response = await (client.get("/api" + path) if payload is None else client.post("/api" + path, json=payload, headers=headers))
    assert response.is_success, (path, response.status_code, response.text)
    return response.json()


async def main():
    original = db.employees.find_one({"id": "p40garcom"}, {"_id": 0})
    for suffix in ("2", "3"):
        db.employees.insert_one({**original, "id": "p40garcom" + suffix, "username": "p40garcom" + suffix})
    employees = ("p40admin","p40caixa1","p40caixa2","p40garcom","p40garcom2","p40garcom3")
    async with AsyncExitStack() as stack:
        sessions = []
        for username in employees:
            client = await stack.enter_async_context(httpx.AsyncClient(base_url=origin, verify=tls, headers={"Origin": origin}))
            status = await call(client, "/auth/login", {"username": username, "password": "P40-Fictitious-Password!"})
            if status.get("mfa") == "enroll":
                secret = (await call(client, "/auth/mfa/enrollment", {}))["secret"]
                await call(client, "/auth/mfa/confirm", {"code": pyotp.TOTP(secret).now()})
            sessions.append(client)
        admin, cashier1, cashier2, *waiters = sessions
        cashiers = (cashier1, cashier2)
        cash = await asyncio.gather(*[call(clerk, "/cash/open", {"opening_amount": 50}, uuid4().hex) for clerk in cashiers])
        printer_agents = []
        for sector in ("cozinha","bar"):
            queue = "Fila simulada " + sector
            printer = await call(admin, "/printers", {"name": "Epson fictícia " + sector, "purpose": sector,
                                "device_name": queue, "paper": "80mm", "copies": 2, "active": True})
            terminal = await call(admin, "/print-agents", {"name": "Agente fictício " + sector, "printer_id": printer["id"]})
            agent = await stack.enter_async_context(httpx.AsyncClient(base_url=origin, verify=tls,
                       headers={"Authorization": "Bearer " + terminal["token"]}))
            printer_agents.append((sector, queue, agent))
        created = [await call(cashier1, "/tables", {"number": 8400+i, "kind": "comanda" if i==1 else "mesa"})
                   for i in range(3)]
        opened = await asyncio.gather(*[call(worker, "/tables/"+table["id"]+"/open", {"people": 2})
                                       for worker, table in zip(waiters, created)])
        contexts = await asyncio.gather(*[call(worker, "/auth/sync-context") for worker in waiters])
        payloads = [{"existing": {"table_id": row["id"], "order_id": row["order_id"]},
                     "table": {"number": row["number"], "kind": row["kind"]},
                     "sync_context": context, "client_ref": f"smart-restaurant-{index}",
                     "items": [{"product_id":"p40product", "qty":1, "expected_price":10},
                               {"product_id":"p41drink", "qty":1, "expected_price":5}]}
                    for index, (row,context) in enumerate(zip(opened,contexts))]
        receipts = await asyncio.gather(*[call(worker,"/offline/tables",payload)
                       for worker,payload in zip(waiters,payloads) for _ in range(2)])
        assert all(receipts[i]==receipts[i+1] for i in (0,2,4))
        verified = await asyncio.gather(*[call(worker,"/smart-sync/receipts/offline-tables",payload)
                                           for worker,payload in zip(waiters,payloads)])
        assert all(row["state"]=="confirmed" for row in verified)
        changed = dict(payloads[0], items=[dict(payloads[0]["items"][0], qty=2)])
        assert (await waiters[0].post("/api/offline/tables",json=changed)).status_code==409
        assert (await waiters[1].post("/api/smart-sync/receipts/offline-tables",json=payloads[0])).status_code==403
        review = await call(waiters[0], "/smart-sync/reviews", {"reference":payloads[0]["client_ref"],
                            "kind":"offline_table","reason":"conflict"})
        assert (await admin.put("/api/smart-sync/reviews/"+review["id"],json={"decision":"retain"})).is_success
        central = await call(admin, "/smart-sync/dashboard")
        assert central["reviews"][0]["status"]=="retain"

        printed = []
        for sector, queue, agent in printer_agents:
            tickets = []
            for _ in range(3):
                job=await call(agent,"/print-agents/jobs/next",{"queue":queue})
                assert job["station"]==sector and job["copies"]==2
                assert len([text for text in job["lines"] if text.startswith("1x ")])==1
                await call(agent,"/print-agents/jobs/"+job["ticket_id"]+"/result",
                      {"attempt_id":job["attempt_id"],"station":sector,"outcome":"spooler_accepted"})
                tickets.append(job["ticket_id"])
            assert len(set(tickets))==3 and await call(agent,"/print-agents/jobs/next",{"queue":queue}) is None
            printed.extend(tickets)
        assert len(set(printed))==6
        assert db.kitchen_tickets.count_documents({})==6
        assert db.offline_table_receipts.count_documents({})==3
        assert db.ingredients.find_one({"id":"p40ing"})["stock"]==97
        assert db.ingredients.find_one({"id":"p41ingdrink"})["stock"]==97

        # A new destination must receive the winning source order only once.
        target = await call(cashier1, "/tables", {"number": 8403, "kind": "comanda"})
        alter = await call(cashier1, "/tables", {"number": 8404, "kind": "comanda"})
        source = opened[0]
        route = "/tables/" + source["id"] + "/transfer"
        transfer_ref = uuid4().hex
        transfer_data = {"target_table_id": target["id"], "expected_order_id": source["order_id"]}
        transfers = await asyncio.gather(*(call(waiters[0], route, transfer_data, transfer_ref) for _ in range(2)))
        assert transfers[0] == transfers[1]
        changed = {**transfer_data, "target_table_id": alter["id"]}
        mismatch = await waiters[0].post("/api" + route, json=changed, headers={"Idempotency-Key": transfer_ref})
        assert mismatch.status_code == 409
        assert db.tables.count_documents({"order_id": source["order_id"]}) == 1
        opened[0] = transfers[0]

        # Absolute stock changes and cash movements each retain a single receipt.
        movement_ref = uuid4().hex
        movement = {"type": "suprimento", "amount": 5, "note": "Ensaio fictício",
                    "expected_session_id": cash[1]["id"], "client_ref": movement_ref}
        movements = await asyncio.gather(*(call(cashier2, "/cash/movement", movement, movement_ref) for _ in range(2)))
        assert movements[0] == movements[1] and len(movements[0]["movements"]) == 1

        restarted = False
        if signal_path := os.environ.get("APOLLO_LAB_RESTART_SIGNAL_DIRECTORY"):
            directory = Path(signal_path)
            (directory / "restart").touch()
            for _ in range(120):
                if (directory / "ready").is_file():
                    restarted = True
                    break
                await asyncio.sleep(0.5)
            assert restarted, "O backend de ensaio não respondeu ao reinício."
            recovered = await call(cashier2, "/smart-sync/operations/lookup", {"reference": movement_ref})
            assert recovered["state"] == "confirmed"
            assert (await call(cashier2, "/cash/current"))["id"] == cash[1]["id"]

        payments = [
            [{"method":"dinheiro","amount":5},{"method":"pix","amount":10}],
            [{"method":"credito","brand":"visa","amount":15}],
            [{"method":"dinheiro","amount":15}],
        ]
        async def pay(index, table, payment):
            path = "/tables/" + table["id"] + "/pay"
            reference = uuid4().hex
            methods = [{**entry, "details": {"reference": reference, "pix_received": True}}
                       if entry["method"] == "pix" else entry for entry in payment]
            body = {"expected_order_id": table["order_id"], "payments": methods, "emit_invoice": False}
            first, second = await asyncio.gather(
                call(cashiers[index % 2], path, body, reference),
                call(cashiers[index % 2], path, body, reference),
            )
            assert first == second
            confirmed = await call(cashiers[index % 2], "/smart-sync/operations/lookup", {"reference": reference})
            assert confirmed["state"] == "confirmed"
            return first

        results = await asyncio.gather(*[pay(index, table, payment)
                                         for index, (table, payment) in enumerate(zip(opened, payments))])
        assert sum(result["order"]["total"] for result in results)==45
        assert db.orders.count_documents({"status":"pago"})==3
        closures = await asyncio.gather(*[call(clerk,"/cash/close",{"expected_session_id":row["id"],"counted_amount":count})
                     for clerk,row,count in zip(cashiers,cash,(70,55))])
        assert all(row["difference"]==0 for row in closures)
        result = {"sessions":6,"waiters":3,"cashiers":2,"paid_orders":3,"total_brl":45,
                  "cash_difference_brl":[row["difference"] for row in closures],
                  "backend_restarted":restarted,"transaction_receipts":db.operation_receipts.count_documents({}),"offline_receipts":3,"kds_tickets":6,"spooler_acceptances":6,"stock_deductions_per_ingredient":3}
        print(json.dumps(result, ensure_ascii=False))


asyncio.run(main())
