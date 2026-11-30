"""Use the disposable HTTPS replica created by test-full-disposable.sh."""
import asyncio
import os
import ssl
from uuid import uuid4

import httpx
import pytest
from pymongo import MongoClient

BASE = os.environ.get("BACKEND_URL")
pytestmark = pytest.mark.skipif(not BASE, reason="requires the disposable HTTPS fixture")


@pytest.mark.asyncio
async def test_receipt_survives_a_later_cash_shift_and_rejects_changed_payload():
    assert BASE.startswith("https://127.0.0.1:")
    assert os.environ["DB_NAME"].startswith("apollo_p40_browser_full_")
    database = MongoClient(os.environ["MONGO_URL"])[os.environ["DB_NAME"]]
    operator = database.employees.find_one({"id": "p40caixa1"}, {"_id": 0})
    identifier = "cash-receipts-" + uuid4().hex
    database.employees.insert_one({**operator, "id": identifier, "username": identifier})
    async with httpx.AsyncClient(base_url=BASE, verify=ssl.create_default_context(cafile=os.environ["APOLLO_TEST_CA_PATH"]),
                                 headers={"Origin": BASE}) as client:
        login = await client.post("/api/auth/login", json={
            "username": identifier, "password": "P40-Fictitious-Password!"})
        assert login.is_success, login.text

        async def post(path, reference, data):
            return await client.post("/api" + path, json=data, headers={"Idempotency-Key": reference})

        opened = await post("/cash/open", uuid4().hex, {"opening_amount": 10})
        assert opened.is_success, opened.text
        original = opened.json()["id"]
        ref = uuid4().hex
        body = {"type": "suprimento", "amount": 5, "note": "Teste fictício", "client_ref": uuid4().hex,
                "expected_session_id": original}
        a, b = await asyncio.gather(post("/cash/movement", ref, body), post("/cash/movement", ref, body))
        assert a.is_success and b.is_success, (a.text, b.text)
        assert a.json() == b.json()
        assert len(a.json()["movements"]) == 1
        receipt = await client.post("/api/smart-sync/operations/lookup", json={"reference": ref})
        assert receipt.json()["state"] == "confirmed"
        changed = await post("/cash/movement", ref, {**body, "amount": 6})
        assert changed.status_code == 409

        close_ref = uuid4().hex
        close_body = {"counted_amount": 15, "expected_session_id": original}
        closed = await post("/cash/close", close_ref, close_body)
        assert closed.is_success and closed.json()["difference"] == 0, closed.text
        next_cash = await post("/cash/open", uuid4().hex, {"opening_amount": 0})
        assert next_cash.is_success and next_cash.json()["id"] != original, next_cash.text
        replay = await post("/cash/close", close_ref, close_body)
        assert replay.is_success and replay.json()["id"] == original, replay.text
        assert database.cash_sessions.count_documents({"opened_by_id": identifier, "status": "aberto"}) == 1
        assert database.operation_receipts.count_documents({"actor_id": identifier, "reference": ref}) == 1
        assert (await post("/cash/close", uuid4().hex,
                           {"counted_amount": 0, "expected_session_id": next_cash.json()["id"]})).is_success
