"""Apollo Access contracts against the disposable MongoDB and normal API dependencies."""
import asyncio
from datetime import datetime, timedelta, timezone

import httpx
import pytest

from lib import work_access
from lib.auth import COOKIE, create_session, secure_hash_pin
from lib.db import db
from server import app

pytestmark = pytest.mark.asyncio(loop_scope="session")
PASSWORD = "Apollo-Access-Ficticio!"
BASE = "http://127.0.0.1"


@pytest.fixture
def lab(monkeypatch):
    if not db.name.startswith("apollo_restore_test_"):
        pytest.skip("Requer MongoDB descartável.")
    monkeypatch.setenv("APOLLO_ACCESS_LAB_DELIVERY", "1")
    monkeypatch.setenv("COOKIE_SECURE", "false")


def browser():
    return httpx.AsyncClient(transport=httpx.ASGITransport(app=app), base_url=f"{BASE}/api",
                             headers={"Origin": BASE})


async def seed(account, role="caixa", **fields):
    await db.employees.insert_one({"id": account, "username": account, "name": account,
                                   "role": role, "active": True, **fields})


async def session(browser, account, mfa=None):
    browser.cookies.set(COOKIE, await create_session(account, mfa_verified_at=mfa), domain="127.0.0.1")


async def authorized_request(admin, public, name):
    receipt = await public.post("/auth/access-recovery/requests", json={"username": name, "reason": "Perda fictícia"})
    assert receipt.status_code == 202, receipt.text
    protocol = receipt.json()["protocol"]
    path = f"/access-recovery/requests/{protocol}"
    assert (await admin.put(path, json={"decision": "verify"})).status_code == 200
    assert (await admin.put(path, json={"decision": "authorize"})).status_code == 400
    approved = await admin.put(path, json={"decision": "authorize", "identity_verified": True})
    assert approved.status_code == 200, approved.text
    return protocol


async def test_work_hours_absolute_time_renewal_and_queue(lab, monkeypatch):
    account = "access-night-lab"
    manager = "access-night-admin"
    await seed(manager, "admin", mfa={"secret": "lab"})
    shift = {"weekday": 6, "start": "22:00", "end": "02:00"}
    start = datetime(2026, 11, 30, 1, tzinfo=timezone.utc)
    policy = {"employment": "temporario", "starts_at": start - timedelta(hours=1),
              "ends_at": start + timedelta(hours=6), "shifts": [shift]}
    await seed(account, password_hash=secure_hash_pin(PASSWORD), pin_hash=secure_hash_pin("819267"), work_access=policy)
    await db.offline_table_receipts.insert_one({"_id": "access-preserved", "order_id": "pending-proof"})
    await db.orders.insert_one({"id": "pending-proof", "waiter_id": account})
    clock = {"at": start - timedelta(minutes=1)}
    monkeypatch.setattr(work_access, "now", lambda: clock["at"])
    try:
        async with browser() as by_password, browser() as by_pin, browser() as admin:
            password = {"username": account, "password": PASSWORD}
            pin = {"pin": "819267", "employee_id": account}
            for client, data in [(by_password, password), (by_pin, pin)]:
                assert (await client.post("/auth/login", json=data)).status_code == 403
            clock["at"] = start
            for client, data in [(by_password, password), (by_pin, pin)]:
                assert (await client.post("/auth/login", json=data)).status_code == 200
            identity = (await by_pin.get("/auth/sync-context")).json()
            clock["at"] = start + timedelta(hours=3, minutes=59)
            assert (await by_password.get("/auth/me")).status_code == 200
            clock["at"] = start + timedelta(hours=4)
            for client, data in [(by_password, password), (by_pin, pin)]:
                assert (await client.get("/auth/me", headers={"Date": "Mon, 30 Nov 2026 02:00:00 GMT"})).status_code == 403
                assert (await client.post("/auth/login", json=data)).status_code == 403
            clock["at"] = start + timedelta(hours=6)
            assert (await by_password.get("/offline/table-profile")).status_code == 403
            assert (await by_password.post("/offline/tables", json={})).status_code == 403
            assert await db.offline_table_receipts.count_documents({"_id": "access-preserved"}) == 1
            await session(admin, manager, datetime.now(timezone.utc))
            invalid = await admin.put(f"/employees/{account}", json={"work_access": {
                "employment": "freelancer", "shifts": [{"weekday": 0, "start": "24:00", "end": "09:00"}]}})
            assert invalid.status_code == 422
            renewed = await admin.put(f"/employees/{account}", json={"work_access": {
                "employment": "efetivo", "ends_at": (clock["at"] + timedelta(days=10)).isoformat()}})
            assert renewed.status_code == 200, renewed.text
            assert (await by_pin.get("/auth/me")).status_code == 401
            assert (await by_pin.post("/auth/login", json=pin)).status_code == 200
            assert (await by_pin.get("/auth/sync-context")).json() == identity
            assert (await admin.delete(f"/employees/{account}")).status_code == 200
            assert (await by_pin.get("/auth/me")).status_code == 401
            assert (await by_pin.post("/auth/login", json=pin)).status_code == 401
            assert await db.orders.count_documents({"id": "pending-proof", "waiter_id": account}) == 1
            actions = set(await db.employee_audit.distinct("action", {"employee_id": account}))
            assert {"access_expired", "access_renewed", "access_revoked"} <= actions
    finally:
        await db.employees.delete_many({"id": {"$in": [account, manager]}})
        await db.offline_table_receipts.delete_one({"_id": "access-preserved"})
        await db.orders.delete_one({"id": "pending-proof"})


async def test_recovery_requests_mfa_single_use_and_replacement(lab, monkeypatch):
    account = "access-recovery-lab"
    manager = "access-recovery-admin"
    unknown = "access-unknown-lab"
    await seed(manager, "admin", mfa={"secret": "lab"})
    await seed(account, "garcom", password_hash=secure_hash_pin(PASSWORD))
    destination = "/auth/access-recovery"
    try:
        async with browser() as admin, browser() as operator, browser() as first, browser() as second:
            assert (await operator.post("/auth/login", json={"username": account, "password": PASSWORD})).status_code == 200
            absent = await first.post(f"{destination}/requests", json={"username": unknown, "reason": "Perda fictícia"})
            assert absent.status_code == 202
            await session(admin, manager)
            assert (await admin.get("/access-recovery/requests")).status_code == 401
            await session(admin, manager, datetime.now(timezone.utc) - timedelta(minutes=6))
            protocol = await authorized_request(admin, first, account)
            assert len(absent.json()["protocol"]) == len(protocol)
            anchor = f"/access-recovery/requests/{protocol}/issue"
            await session(admin, manager)
            assert (await admin.post(anchor, json={"kind": "password"})).status_code == 401
            await session(admin, manager, datetime.now(timezone.utc) - timedelta(minutes=6))
            assert (await admin.post(anchor, json={"kind": "password"})).status_code == 428
            assert (await admin.put(f"/access-recovery/requests/{absent.json()['protocol']}",
                                    json={"decision": "refuse"})).status_code == 200
            for _ in range(2):
                response = await first.post(f"{destination}/requests", json={"username": unknown, "reason": "Perda fictícia"})
                assert response.json()["message"] == absent.json()["message"]
            assert (await first.post(f"{destination}/requests", json={"username": unknown, "reason": "Perda fictícia"})).status_code == 429
            await session(admin, manager, datetime.now(timezone.utc))
            monkeypatch.delenv("APOLLO_ACCESS_LAB_DELIVERY")
            assert (await admin.post(anchor, json={"kind": "password"})).status_code == 503
            monkeypatch.setenv("APOLLO_ACCESS_LAB_DELIVERY", "1")
            preview = await admin.post(anchor, json={"kind": "password"})
            assert preview.status_code == 200, preview.text
            credential = preview.json()["credential"]
            assert preview.headers["cache-control"] == "no-store"
            assert (await operator.get("/auth/me")).status_code == 401
            employee = await db.employees.find_one({"id": account})
            assert credential not in str(employee)
            payload = {"protocol": protocol, "credential": credential}
            responses = await asyncio.gather(first.post(f"{destination}/exchange", json=payload),
                                             second.post(f"{destination}/exchange", json=payload))
            assert sorted(response.status_code for response in responses) == [200, 401]
            winner = first if responses[0].status_code == 200 else second
            assert (await winner.get("/auth/me")).status_code == 401
            assert (await winner.post(f"{destination}/exchange", json=payload)).status_code == 401
            assert (await operator.post("/auth/login", json={"username": account, "password": PASSWORD})).status_code == 403
            replacement = "Apollo-Access-Nova-Ficticia!"
            assert (await winner.post(f"{destination}/replace", json={"credential": replacement})).status_code == 200
            assert (await winner.post(f"{destination}/replace", json={"credential": replacement})).status_code == 401
            logged_in = await operator.post("/auth/login", json={"username": account, "password": replacement})
            assert logged_in.json()["role"] == "garcom"
            audits = (await admin.get(f"/access-recovery/audit/{account}")).json()
            assert {"issued", "used", "sessions_revoked", "replaced"} <= {row["action"] for row in audits}
            assert credential not in str(audits) and replacement not in str(audits)
    finally:
        await db.employees.delete_many({"id": {"$in": [account, manager]}})


async def test_credential_expiry_pin_and_blocked_contract(lab):
    manager = "access-expiry-admin"
    account = "access-expiry-operator"
    await seed(manager, "admin", mfa={"secret": "lab"})
    await seed(account, pin_hash=secure_hash_pin("819268"),
               work_access={"employment": "freelancer", "ends_at": datetime.now(timezone.utc) - timedelta(days=1)})
    try:
        async with browser() as admin, browser() as worker:
            await session(admin, manager, datetime.now(timezone.utc))
            protocol = await authorized_request(admin, worker, account)
            route = f"/access-recovery/requests/{protocol}/issue"
            assert (await admin.post(route, json={"kind": "pin"})).status_code == 403
            assert (await admin.put(f"/employees/{account}", json={"work_access": None})).status_code == 200
            response = await admin.post(route, json={"kind": "pin"})
            assert response.status_code == 200, response.text
            await db.employees.update_one({"id": account}, {"$set": {
                "access_recovery.expires_at": datetime.now(timezone.utc) - timedelta(seconds=1)}})
            blocked = await worker.post("/auth/access-recovery/exchange", json={
                "protocol": protocol, "credential": response.json()["credential"]})
            assert blocked.status_code == 401
            assert (await admin.get(f"/access-recovery/audit/{account}")).json()[-1]["action"] == "expired"
            next_protocol = await authorized_request(admin, worker, account)
            response = await admin.post(f"/access-recovery/requests/{next_protocol}/issue", json={"kind": "pin"})
            assert response.status_code == 200, response.text
            redeemed = await worker.post("/auth/access-recovery/exchange", json={
                "protocol": next_protocol, "credential": response.json()["credential"]})
            assert redeemed.json() == {"kind": "pin"}
            assert (await worker.post("/auth/access-recovery/replace", json={"credential": "819269"})).status_code == 200
            assert (await worker.post("/auth/login", json={"pin": "819269", "employee_id": account})).status_code == 200
    finally:
        await db.employees.delete_many({"id": {"$in": [account, manager]}})
