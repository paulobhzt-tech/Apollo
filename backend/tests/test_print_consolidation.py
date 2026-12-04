"""Operational print controls against a disposable laboratory database."""
import pytest

from lib.db import db
from lib.orders import now
from models.schemas import BrowserPrintAttemptIn, PrintReprintIn
from routers.production import authorize_reprint, print_queue, reserve_print
from fastapi import HTTPException


@pytest.mark.asyncio(loop_scope="session")
async def test_agent_assignment_and_reprint_copies():
    if not db.name.startswith("apollo_restore_test_"):
        pytest.skip("Requer banco descartável")
    station = "test-print-consolidation"
    ticket_id = "test-print-consolidation-ticket"
    actor = {"id": "print-test", "role": "admin"}
    await db.kitchen_tickets.insert_one({"id": ticket_id, "created_at": now(), "status": "novo",
        "items": [{"station": station}], "printed": [], "print_attempts": []})
    await db.print_agents.insert_one({"station": station, "active": True})
    await db.printers.insert_one({"id": "print-consolidation-printer", "purpose": station,
        "active": True, "copies": 2})
    try:
        assert await print_queue(station, actor) == []
        with pytest.raises(HTTPException) as refused:
            await reserve_print(ticket_id, BrowserPrintAttemptIn(station=station, automatic=True), actor)
        assert refused.value.status_code == 409
        collections = (db.orders, db.cash_sessions, db.cash_moves, db.stock_moves)
        before = [await collection.find({}).to_list(None) for collection in collections]
        result = await authorize_reprint(ticket_id, PrintReprintIn(station=station, printer_id="print-consolidation-printer"), actor)
        assert result.copies == 2
        audit = await db.print_audit.find_one({"ticket_id": ticket_id})
        assert audit["copies"] == 2 and audit["printer_id"] == "print-consolidation-printer"
        assert before == [await collection.find({}).to_list(None) for collection in collections]
        assert not (await db.kitchen_tickets.find_one({"id": ticket_id}))["print_attempts"]
    finally:
        await db.print_audit.delete_many({"ticket_id": ticket_id})
        await db.printers.delete_one({"id": "print-consolidation-printer"})
        await db.print_agents.delete_many({"station": station})
        await db.kitchen_tickets.delete_one({"id": ticket_id})
