"""Measure 25 keyed cash movements submitted as 50 concurrent requests."""
import asyncio
import json
import os
import ssl
from contextlib import AsyncExitStack
from time import perf_counter
from urllib.parse import urlsplit
from uuid import uuid4

import httpx
from pymongo import MongoClient


async def main():
    database = os.environ["DB_NAME"]
    mongo_url = os.environ["MONGO_URL"]
    assert os.environ["APOLLO_DISPOSABLE_TESTS"] == "1"
    assert database.startswith(("apollo_p40_browser_p6413_restaurant_", "apollo_p40_browser_p6413_keyed_"))
    assert urlsplit(mongo_url).hostname == "127.0.0.1"
    origin = f"https://127.0.0.1:{int(os.environ['APOLLO_LOAD_PORT'])}"
    trust = ssl.create_default_context(cafile=os.environ["APOLLO_TEST_CA_PATH"])
    durations = []
    references = []

    async with AsyncExitStack() as stack:
        clients = [
            await stack.enter_async_context(httpx.AsyncClient(
                base_url=origin, verify=trust, headers={"Origin": origin}, timeout=20))
            for _ in range(2)
        ]
        for client, username in zip(clients, ("p40caixa1", "p40caixa2")):
            response = await client.post("/api/auth/login", json={
                "username": username, "password": "P40-Fictitious-Password!",
            })
            response.raise_for_status()

        async def post(client, path, body, reference):
            started = perf_counter()
            response = await client.post("/api" + path, json=body, headers={"Idempotency-Key": reference})
            response.raise_for_status()
            if path == "/cash/movement":
                durations.append(perf_counter() - started)
            return response.json()

        openings = await asyncio.gather(*(
            post(client, "/cash/open", {"opening_amount": 0}, uuid4().hex) for client in clients
        ))
        jobs = []
        for number in range(25):
            actor = number % 2
            reference = uuid4().hex
            references.append(reference)
            body = {
                "type": "suprimento", "amount": 1, "note": "Ensaio de concorrência fictício",
                "expected_session_id": openings[actor]["id"], "client_ref": reference,
            }
            jobs.extend(post(clients[actor], "/cash/movement", body, reference) for _ in range(2))
        results = await asyncio.gather(*jobs)
        assert all(results[index] == results[index + 1] for index in range(0, len(results), 2))

        counts = (13, 12)
        closed = await asyncio.gather(*(
            post(client, "/cash/close", {
                "counted_amount": counted, "expected_session_id": shift["id"],
            }, uuid4().hex)
            for client, counted, shift in zip(clients, counts, openings)
        ))
        assert [session["difference"] for session in closed] == [0, 0]
        assert [len(session["movements"]) for session in closed] == list(counts)

    with MongoClient(mongo_url) as connection:
        receipts = connection[database].operation_receipts.count_documents({
            "kind": "cash_movement", "reference": {"$in": references},
        })
        assert receipts == 25, receipts
    durations.sort()

    def percentile(fraction):
        return round(durations[int(fraction * (len(durations) - 1))] * 1000)

    result = {
        "requests": 50, "distinct_cash_receipts": receipts, "cash_differences": [0, 0],
        "p50_ms": percentile(.50), "p95_ms": percentile(.95), "p99_ms": percentile(.99),
    }
    print(json.dumps(result), flush=True)
    assert result["p95_ms"] <= 2000, result


if __name__ == "__main__":
    asyncio.run(main())
