"""Kitchen production workflow safety regression tests."""
import asyncio
from types import SimpleNamespace
from uuid import uuid4

import pytest
from lib.db import db
from models.schemas import TicketStatusIn
from routers import operations
from routers.operations import kds_transition_allowed


@pytest.mark.parametrize("before,after", [
    ("novo", "preparo"),
    ("preparo", "pronto"),
    ("pronto", "entregue"),
    ("novo", "novo"),
    ("preparo", "preparo"),
    ("pronto", "pronto"),
    ("entregue", "entregue"),
])
def test_kds_accepts_forward_steps_and_idempotent_retries(before, after):
    assert kds_transition_allowed(before, after)


@pytest.mark.parametrize("before,after", [
    ("novo", "pronto"),
    ("novo", "entregue"),
    ("preparo", "novo"),
    ("preparo", "entregue"),
    ("pronto", "preparo"),
    ("entregue", "pronto"),
])
def test_kds_rejects_skipped_or_backward_steps(before, after):
    assert not kds_transition_allowed(before, after)


@pytest.mark.asyncio(loop_scope="session")
async def test_concurrent_kds_retries_record_one_transition(monkeypatch):
    if not db.name.startswith("apollo_restore_test_"):
        pytest.skip("Requer MongoDB descartável")
    identifier = uuid4().hex
    await db.kitchen_tickets.insert_one({"id": identifier, "status": "novo"})
    both_reads = asyncio.Event()
    reads = 0

    async def find_one(query, projection):
        nonlocal reads
        ticket = await db.kitchen_tickets.find_one(query, projection)
        if query == {"id": identifier}:
            reads += 1
            if reads == 2:
                both_reads.set()
            await asyncio.wait_for(both_reads.wait(), timeout=5)
        return ticket

    tickets = SimpleNamespace(find_one=find_one, find_one_and_update=db.kitchen_tickets.find_one_and_update)
    monkeypatch.setattr(operations, "db", SimpleNamespace(kitchen_tickets=tickets))
    try:
        target = TicketStatusIn(status="preparo")
        operator = {"id": "kitchen-fixture", "name": "Cozinha fictícia", "role": "cozinha"}
        first, retry = await asyncio.gather(*(operations.kds_update(identifier, target, operator) for _ in range(2)))
        assert first["status"] == retry["status"] == "preparo"
        persisted = await db.kitchen_tickets.find_one({"id": identifier})
        assert len(persisted["status_history"]) == len(persisted["audit_events"]) == 1
    finally:
        await db.kitchen_tickets.delete_one({"id": identifier})


@pytest.mark.asyncio(loop_scope="session")
@pytest.mark.parametrize("dispatched", [False, True])
async def test_kds_ready_preserves_concurrent_delivery_dispatch(monkeypatch, dispatched):
    if not db.name.startswith("apollo_restore_test_"):
        pytest.skip("Requer MongoDB descartável")
    identifier = uuid4().hex
    await db.orders.insert_one({"id": identifier, "channel": "delivery", "delivery_status": "aceito"})
    await db.kitchen_tickets.insert_one({"id": identifier, "order_id": identifier, "status": "preparo"})

    async def update_one(query, changes):
        if dispatched:
            await db.orders.update_one({"id": identifier}, {"$set": {"delivery_status": "saiu"}})
        return await db.orders.update_one(query, changes)

    orders = SimpleNamespace(find_one=db.orders.find_one, update_one=update_one)
    monkeypatch.setattr(operations, "db", SimpleNamespace(kitchen_tickets=db.kitchen_tickets, orders=orders))
    try:
        operator = {"id": "kitchen-fixture", "name": "Cozinha fictícia", "role": "cozinha"}
        ticket = await operations.kds_update(identifier, TicketStatusIn(status="pronto"), operator)
        assert ticket["status"] == "pronto"
        order = await db.orders.find_one({"id": identifier})
        assert order["delivery_status"] == ("saiu" if dispatched else "preparo")
    finally:
        await db.kitchen_tickets.delete_one({"id": identifier})
        await db.orders.delete_one({"id": identifier})
