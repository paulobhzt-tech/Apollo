"""Continuous P64.17 HTTP drill for a newly seeded, isolated loopback fixture."""
import asyncio
import json
import os
import re
import ssl
import time
from collections import Counter
from contextlib import AsyncExitStack
from datetime import datetime, timezone
from pathlib import Path

import httpx
import pyotp
from pymongo import MongoClient

database = os.environ["DB_NAME"]
uri = os.environ["MONGO_URL"]
assert re.fullmatch(r"apollo_p40_browser_load_p6414_p6417_(preflight|endurance)(_[a-z0-9_]{1,24})?", database)
assert re.fullmatch(r"mongodb://127\.0\.0\.1:18658/\?replicaSet=[a-zA-Z0-9_]+&directConnection=true", uri)
db = MongoClient(uri)[database]
base = "https://127.0.0.1:18657"
tls = ssl.create_default_context(cafile=os.environ["APOLLO_TEST_CA_PATH"])
metrics = Counter()
http_ms = Counter()
financial_ms = Counter()
transition = False

def utc():
    return datetime.now(timezone.utc).isoformat()

def checkpoint(data):
    with open("mixed-checkpoints.jsonl", "a") as output:
        output.write(json.dumps({"utc": utc(), **data}) + "\n")
        output.flush()
        os.fsync(output.fileno())

def percentile(samples):
    total = sum(samples.values())
    remaining = (total * 95 + 99) // 100
    for ms, count in sorted(samples.items()):
        remaining -= count
        if remaining <= 0:
            return ms
    return None

async def call(client, path, payload=None, key=None, financial=False, expected=200):
    method = "GET" if payload is None else "POST"
    headers = {"Idempotency-Key": key} if key else {}
    started = time.monotonic()
    try:
        response = await client.request(method, "/api" + path, json=payload, headers=headers)
    except httpx.TransportError:
        metrics["planned_disconnects" if transition else "unexpected_disconnects"] += 1
        if transition and method == "GET":
            return None
        raise
    finally:
        ms = int((time.monotonic() - started) * 1000 + 0.999)
        http_ms[ms] += 1
        if financial:
            financial_ms[ms] += 1
    metrics["http"] += 1
    if financial:
        metrics["financial_http"] += 1
    if response.status_code >= 500:
        metrics["http_5xx"] += 1
    if response.status_code != expected:
        metrics["unexpected_status"] += 1
        raise RuntimeError((path, response.status_code, response.text[:300]))
    return response.json()

async def connect(stack, name):
    client = await stack.enter_async_context(httpx.AsyncClient(
        base_url=base, verify=tls, trust_env=False, timeout=30, headers={"Origin": base}))
    status = await call(client, "/auth/login", {"username": name, "password": "P40-Fictitious-Password!"})
    if status.get("mfa") == "enroll":
        secret = (await call(client, "/auth/mfa/enrollment", {}))["secret"]
        await call(client, "/auth/mfa/confirm", {"code": pyotp.TOTP(secret).now()})
    return client

async def repeat(client, path, payload, reference, financial=False):
    first, replay = await asyncio.gather(*(call(client, path, payload, reference, financial) for _ in range(2)))
    assert first == replay, path
    return first

async def cycle(index, admin, cashier_a, cashier_b, waiter):
    global transition
    label = f"apollo-p6417-endurance-{index:02d}"
    start_cash = 100
    cash_a, cash_b = await asyncio.gather(*(call(client, "/cash/open", {"opening_amount": start_cash},
        label + "-" + suffix, True) for client, suffix in [(cashier_a, "a-open"), (cashier_b, "b-open")]))
    src = await call(admin, "/tables", {"number": 1000 + index * 2, "kind": "mesa"})
    dst = await call(admin, "/tables", {"number": 1001 + index * 2, "kind": "comanda"})
    src = await call(waiter, f"/tables/{src['id']}/open", {"people": 2}, label + "-table-open")
    context = await call(waiter, "/auth/sync-context")
    offline = {"existing": {"table_id": src["id"], "order_id": src["order_id"]},
               "table": {"number": src["number"], "kind": src["kind"]}, "sync_context": context,
               "client_ref": label + "-offline",
               "items": [{"product_id": "p40product", "qty": 1, "expected_price": 10}]}
    Path("evidence", label + "-pending.json").write_text(json.dumps(offline))
    if index in (2, 25):
        restart = Path("mixed-restart")
        ready = Path("mixed-ready")
        ready.unlink(missing_ok=True)
        transition = True
        try:
            restart.touch()
            for _ in range(120):
                if ready.is_file():
                    break
                await asyncio.sleep(.5)
            assert ready.is_file(), "Backend restart failed"
        finally:
            transition = False
    await repeat(waiter, "/offline/tables", offline, label + "-offline")
    confirmed = await call(waiter, "/smart-sync/receipts/offline-tables", offline)
    assert confirmed["state"] == "confirmed"
    transfer = await repeat(waiter, f"/tables/{src['id']}/transfer",
                            {"target_table_id": dst["id"], "expected_order_id": src["order_id"]}, label + "-transfer")
    assert transfer["id"] == dst["id"]
    payment = {"expected_order_id": src["order_id"], "payments": [{"method": "dinheiro", "amount": 10}],
               "emit_invoice": False}
    sale = {"client_ref": label + "-sale", "items": [{"product_id": "p40product", "qty": 1}],
            "payments": [{"method": "dinheiro", "amount": 10}], "emit_invoice": False, "send_to_kitchen": False}
    table_order, pdv_order = await asyncio.gather(
        repeat(cashier_a, f"/tables/{dst['id']}/pay", payment, label + "-pay", True),
        repeat(cashier_b, "/pdv/sale", sale, label + "-sale", True))
    refund = pdv_order["order"]
    if index % 2:
        await repeat(admin, f"/orders/{refund['id']}/cancel", {"reason": "Cancelamento fictício"}, label + "-cancel", True)
    else:
        await repeat(admin, f"/orders/{refund['id']}/items/{refund['items'][0]['id']}/refund",
                     {"reason": "Estorno fictício"}, label + "-refund", True)
    assert table_order["order"]["total"] == 10
    found = await call(cashier_a, "/smart-sync/operations/lookup", {"reference": label + "-pay"})
    assert found["state"] == "confirmed"
    movement = {"type": "suprimento", "amount": 5, "note": "P64.17 fictício",
                "expected_session_id": cash_b["id"], "client_ref": label + "-movement"}
    await repeat(cashier_b, "/cash/movement", movement, label + "-movement", True)
    closures = await asyncio.gather(*(call(client, "/cash/close", {"counted_amount": amount,
        "expected_session_id": row["id"]}, label + "-" + suffix, True)
        for client, amount, row, suffix in [(cashier_a, 110, cash_a, "a-close"), (cashier_b, 105, cash_b, "b-close")]))
    assert all(row["difference"] == 0 for row in closures)
    assert db.orders.count_documents({"client_ref": sale["client_ref"]}) == 1
    assert db.tables.count_documents({"order_id": src["order_id"]}) == 0
    assert db.orders.count_documents({"id": src["order_id"], "status": "pago"}) == 1
    assert db.offline_table_receipts.count_documents({}) == index
    expected_stock = 100 - index
    assert db.ingredients.find_one({"id": "p40ing"})["stock"] == expected_stock
    lots = {row["id"]: row["remaining_qty"] for row in db.purchases.find({"ingredient_id": "p40ing"})}
    assert lots == {"p40lot": 90 - max(0, index - 10), "p6417-early": max(0, 10 - index)}, lots
    checkpoint({"cycle": index, "stock_expected": expected_stock, "lots": lots, "cash_differences": [0, 0],
                "table_order": src["order_id"], "refunded_sale": refund["id"]})

async def main():
    test_seconds = int(os.environ.get("APOLLO_P6417_PREFLIGHT_SECONDS", "0"))
    assert test_seconds in (0, 120)
    seconds = test_seconds or 28800
    lot = db.purchases.find_one({"id": "p40lot"}, {"_id": 0})
    assert lot["remaining_qty"] == 100
    db.purchases.update_one({"id": "p40lot"}, {"$set": {"qty": 90, "remaining_qty": 90, "total_cost": 360}})
    db.purchases.insert_one({**lot, "id": "p6417-early", "qty": 10, "remaining_qty": 10,
                             "expiry_date": "2099-01-01", "total_cost": 40})
    template = db.employees.find_one({"id": "p40garcom"}, {"_id": 0, "mfa": 0})
    names = [f"p6417reader{i:02d}" for i in range(46)]
    db.employees.insert_many([{**template, "id": name, "username": name, "name": name} for name in names])
    async with AsyncExitStack() as stack:
        async def group():
            clients = []
            for i in range(0, len(names), 5):
                clients.extend(await asyncio.gather(*(connect(stack, name) for name in names[i:i+5])))
            return clients
        readers = await group()
        operators = await asyncio.gather(*(connect(stack, name) for name in
            ("p40admin", "p40caixa1", "p40caixa2", "p40garcom")))
        assert len(readers) + len(operators) == 50
        metrics.clear()
        http_ms.clear()
        financial_ms.clear()
        start = time.monotonic()
        deadline = start + seconds
        checkpoint({"event": "start", "duration_target_s": seconds, "sessions": 50, "preflight": bool(test_seconds)})
        active = 0
        async def read(client, index):
            nonlocal active
            active += 1
            counter = index
            try:
                while time.monotonic() < deadline:
                    path = ("/products", "/tables")[counter % 2]
                    try:
                        await call(client, path)
                    except (httpx.HTTPError, RuntimeError) as exc:
                        checkpoint({"event": "reader_error", "reader": index, "detail": str(exc)})
                    counter += 1
                    await asyncio.sleep(.35)
            finally:
                active -= 1

        async def write():
            interval = 30 if test_seconds else 600
            for index, scheduled in enumerate(range(0, seconds, interval), 1):
                await asyncio.sleep(max(0, start + scheduled - time.monotonic()))
                try:
                    await cycle(index, *operators)
                except Exception as error:
                    checkpoint({"event": "cycle_error", "cycle": index, "error": repr(error)})
                    raise

        async def monitor():
            previous = 0
            previous_at = start
            while time.monotonic() < deadline:
                await asyncio.sleep(min(60, max(0, deadline-time.monotonic())))
                observed = time.monotonic()
                calls = metrics["http"]
                checkpoint({"event": "sample", "elapsed_s": round(observed-start, 3),
                            "http_per_second": round((calls-previous)/(observed-previous_at), 2),
                            "reader_tasks": active, "authenticated_sessions": 50, "http_p95_ms": percentile(http_ms),
                            "financial_p95_ms": percentile(financial_ms), "counts": dict(metrics)})
                previous, previous_at = calls, observed
        outcome = await asyncio.gather(write(), monitor(), *(read(client, index) for index, client in enumerate([*readers, *operators])),
                                       return_exceptions=True)
        errors = [str(result) or repr(result) for result in outcome if isinstance(result, BaseException)]
        summary = {"duration_s": time.monotonic()-start, "preflight": bool(test_seconds),
                   "http_p95_ms": percentile(http_ms), "financial_p95_ms": percentile(financial_ms),
                   "http_histogram_ms": dict(http_ms), "financial_histogram_ms": dict(financial_ms),
                   "counts": dict(metrics), "errors": errors,
                   "http_per_second": metrics["http"]/(time.monotonic()-start)}
        checkpoint({"event": "end", **summary})
        Path("mixed-result.json").write_text(json.dumps(summary, indent=2))
        assert not errors, errors
        assert not any(metrics[key] for key in ("http_5xx", "unexpected_disconnects", "unexpected_status")), metrics
        assert summary["http_p95_ms"] <= 1000 and summary["financial_p95_ms"] <= 2000, summary

asyncio.run(main())
