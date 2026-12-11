"""Smart Sync exercises real session checks and synthetic MongoDB receipts."""
from datetime import datetime, timedelta, timezone
from types import SimpleNamespace

import httpx
import pytest
from fastapi import HTTPException, Response

from lib.auth import COOKIE, create_session
from lib.db import db
from lib.smart_devices import COOKIE as DEVICE_COOKIE
from models.schemas import QuickSaleIn
from routers.operations import sale_fingerprint
from routers import smart_sync
from server import app

pytestmark = pytest.mark.asyncio(loop_scope="session")
ORIGIN = "http://127.0.0.1"


async def terminal(identifier, mfa=None):
    client = httpx.AsyncClient(transport=httpx.ASGITransport(app=app), base_url=f"{ORIGIN}/api",
                               headers={"Origin": ORIGIN})
    client.cookies.set(COOKIE, await create_session(identifier, mfa_verified_at=mfa), domain="127.0.0.1")
    return client


async def test_device_enforcement_receipt_isolation_and_review(monkeypatch):
    if not db.name.startswith("apollo_restore_test_"):
        pytest.skip("Requer MongoDB descartável")
    monkeypatch.setenv("COOKIE_SECURE", "false")
    stamp = datetime.now(timezone.utc)
    admin, worker, outsider = "smart-test-admin", "smart-test-worker", "smart-test-other"
    tenant = "smart-test-restaurant"
    await db.employees.insert_many([
        {"id": admin, "role": "admin", "name": admin, "active": True, "tenant_id": tenant, "mfa": {"secret": "fixture"}},
        {"id": worker, "role": "caixa", "name": worker, "active": True, "tenant_id": tenant},
        {"id": outsider, "role": "admin", "name": outsider, "active": True, "tenant_id": "other", "mfa": {"secret": "fixture"}},
    ])
    async with await terminal(admin, stamp) as supervisor, await terminal(admin, stamp) as enrolment,             await terminal(worker) as clerk, await terminal(outsider, stamp) as foreign:
        route = "/smart-sync"
        registered = await clerk.post(f"{route}/device", json={"name": "Caixa fictício", "kind": "web"})
        assert registered.status_code == 201, registered.text
        code = registered.json()["id"]
        proof = clerk.cookies.get(DEVICE_COOKIE)
        assert proof not in str(await db.smart_sync_devices.find_one({"id": code}))
        observation = {"pending": 2, "review": 1}
        contact = (await clerk.post(f"{route}/heartbeat", json=observation)).json()
        assert contact["device_status"] == "pending"
        assert contact["confirmed_at"] is None
        assert (await clerk.get(f"{route}/dashboard")).status_code == 403
        request = {"reference": "sale-smart-test", "kind": "sale", "reason": "unknown"}
        assert (await clerk.post(f"{route}/reviews", json=request)).status_code == 403
        action = f"{route}/devices/{code}"
        assert (await foreign.put(action, json={"status": "authorized"})).status_code == 404
        assert (await foreign.get(f"{route}/dashboard")).json()["total_devices"] == 0
        async with await terminal(admin, stamp - timedelta(minutes=7)) as stale:
            assert (await stale.put(action, json={"status": "authorized"})).status_code == 428
        assert (await supervisor.put(action, json={"status": "authorized"})).status_code == 200
        review = (await clerk.post(f"{route}/reviews", json=request)).json()
        assert review == (await clerk.post(f"{route}/reviews", json=request)).json()
        assert (await supervisor.put(f"{route}/reviews/{review['id']}", json={"decision": "reviewed"})).status_code == 200

        body = {"items": [{"product_id": "fictional", "qty": 1}], "payments": [{"method": "dinheiro", "amount": 10}],
                "client_ref": request["reference"], "sync_context": (await clerk.get("/auth/sync-context")).json()}
        receipt = f"{route}/receipts/sale"
        assert (await clerk.post(receipt, json=body)).json() == {"state": "absent"}
        await db.settings.insert_one({"_id": "smart_sync_last_restore", "at": stamp})
        try:
            assert (await clerk.post(receipt, json=body)).status_code == 409
        finally:
            await db.settings.delete_one({"_id": "smart_sync_last_restore"})
        await db.orders.insert_one({"id": "smart-paid-order", "client_ref": body["client_ref"], "waiter_id": worker,
                                    "request_fingerprint": sale_fingerprint(QuickSaleIn(**body)), "status": "pago"})
        assert (await clerk.post(receipt, json=body)).json()["state"] == "confirmed"
        assert (await clerk.post(receipt, json={**body, "customer_name": "Divergente"})).status_code == 409
        assert await db.orders.count_documents({"client_ref": body["client_ref"]}) == 1
        contact = (await clerk.post(f"{route}/heartbeat", json=observation)).json()
        assert contact["contact_at"] and contact["confirmed_at"]
        view = (await supervisor.get(f"{route}/dashboard")).json()
        assert view["devices"][0]["observation"]["pending"] == 2
        assert view["reviews"][0]["status"] == "reviewed"
        assert "proof_hash" not in str(view) and proof not in str(view)

        reference = "test-receipt-reconciliation"
        operation_review = (await clerk.post(f"{route}/reviews", json={
            "reference": reference, "kind": "operation", "reason": "unknown",
        })).json()
        resolve = f"{route}/reviews/{operation_review['id']}"
        assert (await supervisor.put(resolve, json={"decision": "confirmed"})).status_code == 409
        assert (await foreign.put(resolve, json={"decision": "confirmed"})).status_code == 409
        await db.operation_receipts.insert_one({
            "server_id": body["sync_context"]["server_id"], "establishment_id": tenant,
            "actor_id": worker, "reference": reference, "kind": "cash_movement", "confirmed_at": stamp, "epoch": None,
        })
        assert (await supervisor.put(resolve, json={"decision": "confirmed"})).json() == {"status": "confirmed"}
        assert (await supervisor.put(resolve, json={"decision": "confirmed"})).status_code == 409
        logged = await db.smart_sync_reviews.find_one({"_id": operation_review["id"]})
        assert logged["verified_receipt"]["kind"] == "cash_movement"
        assert logged["events"][-1]["actor_id"] == admin

        admin_device = await enrolment.post(f"{route}/device", json={"name": "Admin fictício", "kind": "pwa"})
        admin_id = admin_device.json()["id"]
        assert (await supervisor.put(f"{route}/devices/{admin_id}", json={"status": "authorized"})).status_code == 200
        assert (await enrolment.put(f"{route}/policy", json={"enforced": True})).status_code == 200
        assert (await enrolment.put(action, json={"status": "revoked"})).status_code == 200
        assert (await clerk.post(receipt, json=body)).status_code == 403
        replacement_body = {"name": "Caixa fictício substituto", "kind": "web"}
        replacement = await clerk.post(f"{route}/device", json=replacement_body)
        assert replacement.status_code == 201, replacement.text
        replacement_id = replacement.json()["id"]
        replacement_row = await db.smart_sync_devices.find_one({"id": replacement_id})
        assert replacement_row["replaces"] == code
        assert replacement_row["status"] == "pending"
        assert clerk.cookies.get(DEVICE_COOKIE) != proof
        assert (await clerk.post(f"{route}/device", json=replacement_body)).status_code == 409
        assert (await clerk.post(receipt, json=body)).status_code == 403
        assert (await enrolment.put(f"{route}/devices/{replacement_id}", json={"status": "authorized"})).status_code == 200
        assert (await clerk.post(receipt, json=body)).json()["state"] == "confirmed"
        clerk.cookies.delete(DEVICE_COOKIE, domain="127.0.0.1", path="/")
        assert (await clerk.post(receipt, json=body)).status_code == 403
        assert (await clerk.post(f"{route}/device", json=replacement_body)).status_code == 403
        async with await terminal(worker) as fresh:
            assert (await fresh.post(receipt, json=body)).status_code == 403
            assert (await fresh.post(f"{route}/device", json={"name": "Novo terminal", "kind": "pwa"})).status_code == 201
            assert (await fresh.post(receipt, json=body)).status_code == 403

    await db.smart_sync_devices.delete_many({"establishment_id": tenant})
    await db.smart_sync_policy.delete_many({"establishment_id": tenant})
    await db.smart_sync_reviews.delete_many({"establishment_id": tenant})
    await db.operation_receipts.delete_many({"establishment_id": tenant})
    await db.orders.delete_one({"id": "smart-paid-order"})
    await db.employees.delete_many({"id": {"$in": [admin, worker, outsider]}})


@pytest.mark.parametrize("starting_restore", [False, True])
async def test_receipt_epoch_checks_restore_started_during_legacy_upgrade(monkeypatch, starting_restore):
    if not db.name.startswith("apollo_restore_test_"):
        pytest.skip("Requer MongoDB descartável")
    key = {"_id": "smart_sync_last_restore"}
    await db.settings.insert_one({**key, "at": datetime.now(timezone.utc)})

    async def upgrade(*args, **kwargs):
        if starting_restore:
            await db.settings.update_one(
                key, {"$set": {"operation_epoch": "restore-in-progress", "operation_ready": False}})
        return await db.settings.find_one_and_update(*args, **kwargs)

    settings = SimpleNamespace(find_one=db.settings.find_one, find_one_and_update=upgrade)
    monkeypatch.setattr(smart_sync, "db", SimpleNamespace(settings=settings))
    try:
        response = Response()
        operator = {"id": "epoch-fixture"}
        if starting_restore:
            with pytest.raises(HTTPException) as unavailable:
                await smart_sync.receipt_epoch(response, operator)
            assert unavailable.value.status_code == 503
            assert unavailable.value.headers["Cache-Control"] == "no-store"
            assert (await db.settings.find_one(key))["operation_epoch"] == "restore-in-progress"
        else:
            context = await smart_sync.receipt_epoch(response, operator)
            assert len(context["epoch"]) == 32
            assert context["epoch"] == (await db.settings.find_one(key))["operation_epoch"]
            assert response.headers["Cache-Control"] == "no-store"
    finally:
        await db.settings.delete_one(key)


@pytest.mark.parametrize("case,expected", [
    ("authorized", None), ("revoked", 403), ("restoring", 409),
    ("old_epoch", 409), ("changed_body", 409), ("missing_receipt", 409),
])
async def test_concurrent_receipt_recovery_preserves_security(monkeypatch, case, expected):
    from unittest.mock import AsyncMock
    from pymongo.errors import DuplicateKeyError
    from lib import operation_receipts as receipts

    reference = "synthetic-operation-001"
    user = {"id": "fictional-cashier"}
    identity = {"server_id": "test-server", "establishment_id": "test-store"}
    body = {"amount": 10}
    fingerprint = receipts.digest(["cash_movement", "test-shift", body])
    receipt = {"fingerprint": fingerprint, "result": {"ok": True}, "epoch": "current"}
    restore = {"operation_epoch": "current", "operation_ready": True}
    if case == "restoring":
        restore["operation_ready"] = False
    if case == "old_epoch":
        receipt["epoch"] = "old"
    if case == "changed_body":
        receipt["fingerprint"] = "different"
    if case == "missing_receipt":
        receipt = None

    session = object()
    apply = AsyncMock()
    mark = AsyncMock()
    claim = AsyncMock(side_effect=HTTPException(403, "revoked") if case == "revoked" else None)
    find_receipt = AsyncMock(return_value=receipt)
    find_restore = AsyncMock(return_value=restore)
    monkeypatch.setattr(receipts, "db", SimpleNamespace(
        operation_receipts=SimpleNamespace(find_one=find_receipt),
        settings=SimpleNamespace(find_one=find_restore),
    ))
    monkeypatch.setattr(receipts, "receipt_key", AsyncMock(return_value=("synthetic-key", identity)))
    monkeypatch.setattr(receipts, "claim_operation_device", claim)
    monkeypatch.setattr(receipts, "mark_verified_receipt", mark)

    attempts = []
    async def transaction(callback, *, required=False):
        assert required
        attempts.append(callback)
        if len(attempts) == 1:
            raise DuplicateKeyError("synthetic collision")
        return await callback(session)

    monkeypatch.setattr(receipts, "with_order_transaction", transaction)
    request = SimpleNamespace(headers={"Idempotency-Key": reference})
    if expected is None:
        assert await receipts.run_operation(request, user, "cash_movement", "test-shift", body, apply) == {"ok": True}
        mark.assert_awaited_once_with(request, reference, "cash_movement")
    else:
        with pytest.raises(HTTPException) as error:
            await receipts.run_operation(request, user, "cash_movement", "test-shift", body, apply)
        assert error.value.status_code == expected
        mark.assert_not_awaited()
    assert len(attempts) == 2
    claim.assert_awaited_once_with(request, identity, session)
    apply.assert_not_awaited()
    if case == "revoked":
        find_receipt.assert_not_awaited()
    else:
        find_receipt.assert_awaited_once_with({"_id": "synthetic-key"}, session=session)
        if case != "missing_receipt":
            find_restore.assert_awaited_once_with({"_id": "smart_sync_last_restore"}, session=session)
