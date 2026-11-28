import asyncio

import httpx
import pytest
from pymongo.errors import ServerSelectionTimeoutError

from server import app, db


@pytest.mark.asyncio
@pytest.mark.parametrize(
    ("index_result", "ping_fails", "status", "indexes"),
    [(True, False, 200, "healthy"), (False, False, 503, "degraded"), (None, True, 503, "pending")],
)
async def test_api_health_reports_readiness_without_connection_details(
    monkeypatch, index_result, ping_fails, status, indexes,
):
    async def ping(command):
        assert command == "ping"
        if ping_fails:
            raise ServerSelectionTimeoutError("private endpoint")
        return {"ok": 1}

    index_task = asyncio.get_running_loop().create_future()
    if index_result is not None:
        index_task.set_result(index_result)
    monkeypatch.setattr(db, "command", ping)
    monkeypatch.setattr(app.state, "index_task", index_task, raising=False)

    async with httpx.AsyncClient(transport=httpx.ASGITransport(app), base_url="http://localhost") as client:
        assert (await client.get("/api/health/live")).json() == {"status": "alive"}
        ready = await client.get("/api/health/ready")

    assert ready.status_code == status
    assert ready.headers["cache-control"] == "no-store"
    assert ready.json() == {
        "status": "ready" if status == 200 else "not_ready",
        "components": {"database": "unavailable" if ping_fails else "reachable", "indexes": indexes},
    }
