"""Exercise official order and print routes on a disposable Mongo replica set."""

from uuid import uuid4

import httpx
import pytest
from fastapi import FastAPI

from lib.auth import current_user
from lib.db import db
from lib.orders import build_items
from lib.sync_identity import sync_context
from models.schemas import OrderItemIn
from routers import operations, print_agents, production, tables


@pytest.mark.asyncio(loop_scope="session")
async def test_combo_routes_finance_inventory_print_and_retries():
    if not db.name.startswith("apollo_partial_ci"):
        pytest.skip("Requer MongoDB descartável com transações")
    prefix = "combo-" + uuid4().hex
    grill, bar, silent = (f"{prefix}-{key}" for key in ("grill", "bar", "silent"))
    ingredient = prefix + "-stock"
    combo_id = prefix + "-bundle"
    table_id, order_id, cash_id = (f"{prefix}-{key}" for key in ("table", "order", "cash"))
    actor = {"id": prefix, "name": "Operador fictício", "role": "admin"}
    app = FastAPI()
    for module in (operations, tables, print_agents, production):
        app.include_router(module.router)
    app.dependency_overrides[current_user] = lambda: actor
    await db.orders.create_index("client_ref", unique=True,
                                 partialFilterExpression={"client_ref": {"$type": "string"}})
    await db.ingredients.insert_one({"id": ingredient, "name": "Insumo fictício", "stock": 0, "cost_per_unit": 2})
    await db.categories.insert_one({"id": prefix, "station": bar})
    await db.products.insert_many([
        {"id": grill, "name": "Espeto fictício", "station": grill, "category_id": prefix, "price": 100,
         "active": True, "recipe": [{"ingredient_id": ingredient, "qty": 1}]},
        {"id": bar, "name": "Bebida fictícia", "category_id": prefix, "price": 100, "active": True},
        {"id": silent, "name": "Guarnição fictícia", "station": grill, "category_id": prefix, "price": 100,
         "active": True, "print_ticket": False},
        {"id": prefix + "-conventional", "name": "Convencional fictício", "category_id": prefix, "price": 5,
         "active": True, "station": grill, "options": [{"name": "Adicional", "choices": [
             {"name": "Escolha", "price": 2, "product_id": bar}
         ]}]},
        {"id": combo_id, "name": "Combo fictício", "category_id": prefix, "price": 25, "active": True,
         "route_components": True, "options": [
             {"name": name, "required": True, "choices": [
                 {"name": "Escolha", "price": 0, "product_id": product_id, "component_qty": quantity}
             ]} for name, product_id, quantity in (("Espeto", grill, 2), ("Bebida", bar, 1), ("Extra", silent, 1))
         ]},
    ])
    await db.cash_sessions.insert_one({"id": cash_id, "status": "aberto"})
    await db.tables.insert_one({"id": table_id, "number": 128, "status": "ocupada", "order_id": order_id, "waiter_id": prefix})
    await db.orders.insert_one({"id": order_id, "number": 128, "channel": "mesa", "source": "mesa",
                                "table_id": table_id, "status": "aberto", "items": [], "subtotal": 0, "total": 0})
    item = {"product_id": combo_id, "qty": 2, "options": [
        {"group": group, "name": "Escolha"} for group in ("Espeto", "Bebida", "Extra")
    ]}
    sale = {"client_ref": prefix, "items": [item], "payments": [{"method": "dinheiro", "amount": 50}],
            "emit_invoice": False, "send_to_kitchen": True}
    try:
        conventional, = await build_items([OrderItemIn(
            product_id=prefix + "-conventional", qty=1, options=[{"group": "Adicional", "name": "Escolha"}]
        )], channel="comanda")
        assert not conventional.components and conventional.produce_parent
        assert (conventional.station, conventional.unit_price, conventional.options) == (grill, 7, ["Adicional: Escolha"])
        async with httpx.AsyncClient(transport=httpx.ASGITransport(app=app), base_url="http://fixture") as client:
            tokens = {}
            for station in (grill, bar):
                await db.environments.insert_one({"key": station, "name": station})
                await db.printers.insert_one({"id": station, "active": True, "paper": "80mm", "purpose": station,
                                              "device_name": station, "copies": 2})
                response = await client.post("/print-agents", json={"name": station, "printer_id": station})
                assert response.status_code == 201, response.text
                tokens[station] = {"Authorization": f"Bearer {response.json()['token']}"}

            response = await client.post("/pdv/sale", json=sale)
            assert response.status_code == 409, response.text
            assert await db.orders.count_documents({"client_ref": prefix}) == 0
            assert await db.kitchen_tickets.count_documents({"items.station": {"$in": [grill, bar]}}) == 0
            await db.ingredients.update_one({"id": ingredient}, {"$set": {"stock": 10}})
            response = await client.post("/pdv/sale", json=sale)
            assert response.status_code == 200, response.text
            paid = response.json()["order"]
            assert paid["total"] == 50 and len(paid["items"]) == 1
            assert (await client.post("/pdv/sale", json=sale)).json()["order"]["id"] == paid["id"]
            assert await db.kitchen_tickets.count_documents({"order_id": paid["id"]}) == 2
            for station, expected in ((grill, "4x Espeto fictício"), (bar, "2x Bebida fictícia")):
                req = {"queue": station}
                job = (await client.post("/print-agents/jobs/next", json=req, headers=tokens[station])).json()
                assert job["copies"] == 2 and expected in job["lines"]
                assert "Guarnição fictícia" not in " ".join(job["lines"])
                assert (await client.post("/print-agents/jobs/next", json=req, headers=tokens[station])).json() is None
                route = f"/print-agents/jobs/{job['ticket_id']}/result"
                result = {"attempt_id": job["attempt_id"], "station": station, "outcome": "indeterminate"}
                assert (await client.post(route, json=result, headers=tokens[station])).status_code == 200
                assert (await client.post(route, json=result, headers=tokens[station])).status_code == 200
                review = {"attempt_id": job["attempt_id"], "station": station, "printed": False}
                assert (await client.post(f"/kds/tickets/{job['ticket_id']}/print-review", json=review)).status_code == 200
                recovered = (await client.post("/print-agents/jobs/next", json=req, headers=tokens[station])).json()
                assert recovered["ticket_id"] == job["ticket_id"] and recovered["attempt_id"] != job["attempt_id"]
                result.update(attempt_id=recovered["attempt_id"], outcome="spooler_accepted")
                assert (await client.post(route, json=result, headers=tokens[station])).status_code == 200

            slot = paid["items"][0]["id"]
            path = f"/orders/{paid['id']}/items/{slot}/refund"
            result = await client.post(path, json={"reason": "Estorno fictício"})
            assert result.status_code == 200, result.text
            assert result.json()["refunded_total"] == 50
            assert (await client.post(path, json={"reason": "Estorno fictício"})).status_code == 400
            assert (await db.ingredients.find_one({"id": ingredient}))["stock"] == 10
            assert await db.kitchen_tickets.count_documents({"order_id": paid["id"], "cancelled_at": {"$ne": None}}) == 2

            table_path = f"/tables/{table_id}/items"
            add = {"order_id": order_id, "client_ref": prefix, "items": [item]}
            for _ in range(2):
                response = await client.post(table_path, json=add)
                assert response.status_code == 200, response.text
                assert response.json()["total"] == 50 and len(response.json()["items"]) == 1
            tickets = await db.kitchen_tickets.find({"order_id": order_id}).to_list(None)
            assert len(tickets) == 2
            slot = response.json()["items"][0]["id"]
            for state in ("preparo", "pronto"):
                assert (await client.patch(f"/kds/tickets/{tickets[0]['id']}", json={"status": state})).status_code == 200
            assert (await client.get(f"/tables/{table_id}/item-progress")).json() == {slot: "novo"}
            cancelled = await client.post(f"{table_path}/{slot}/cancel", json={"reason": "Redução fictícia", "qty": 1})
            assert cancelled.status_code == 200, cancelled.text
            assert cancelled.json()["total"] == 25
            tickets = await db.kitchen_tickets.find({"order_id": order_id}).to_list(None)
            assert sorted(line["qty"] for ticket in tickets for line in ticket["items"]) == [1, 1, 2]
            assert (await db.ingredients.find_one({"id": ingredient}))["stock"] == 8
            actor["role"] = "garcom"
            mobile = {
                "client_ref": prefix + "-mobile", "sync_context": await sync_context(actor),
                "table": {"number": 128}, "existing": {"table_id": table_id, "order_id": order_id},
                "items": [{**item, "expected_price": 25}],
            }
            for _ in range(2):
                synced = await client.post("/offline/tables", json=mobile)
                assert synced.status_code == 200, synced.text
                assert synced.json() == {"table_id": table_id, "order_id": order_id}
            checked = await client.post("/smart-sync/receipts/offline-tables", json=mobile)
            assert checked.status_code == 200, checked.text
            assert checked.json()["state"] == "confirmed"
            assert await db.kitchen_tickets.count_documents({"order_id": order_id}) == 4
            open_order = await db.orders.find_one({"id": order_id})
            assert open_order["total"] == 75
            slot = open_order["items"][-1]["id"]
            assert (await db.ingredients.find_one({"id": ingredient}))["stock"] == 4
            actor["role"] = "admin"
            pay = await client.post(f"/tables/{table_id}/partial-bill/pay", json={
                "quantities": {slot: 1}, "client_ref": prefix + "-partial",
                "payment": {"payments": [{"method": "dinheiro", "amount": 25}], "emit_invoice": False},
            })
            assert pay.status_code == 200, pay.text
            receipt = pay.json()["order"]
            refunded = await client.post(f"/orders/{receipt['id']}/items/{slot}/refund", json={"reason": "Estorno da cota"})
            assert refunded.status_code == 200, refunded.text
            assert refunded.json()["refunded_total"] == 25
            assert (await db.orders.find_one({"id": order_id}))["total"] == 50
            assert (await db.ingredients.find_one({"id": ingredient}))["stock"] == 6
            active_tickets = await db.kitchen_tickets.find({"order_id": order_id, "items.order_item_id": slot}).to_list(None)
            assert sorted(line["qty"] for ticket in active_tickets for line in ticket["items"]) == [1, 1, 2]
    finally:
        orders = await db.orders.find({"$or": [{"id": order_id}, {"parent_order_id": order_id}, {"client_ref": prefix}]}, {"id": 1}).to_list(None)
        order_ids = [order["id"] for order in orders]
        await db.kitchen_tickets.delete_many({"order_id": {"$in": order_ids}})
        await db.orders.delete_many({"id": {"$in": order_ids}})
        await db.offline_table_receipts.delete_many({"order_id": order_id})
        await db.tables.delete_one({"id": table_id})
        await db.cash_sessions.delete_one({"id": cash_id})
        await db.print_agents.delete_many({"created_by": prefix})
        await db.environments.delete_many({"key": {"$in": [grill, bar]}})
        await db.printers.delete_many({"id": {"$in": [grill, bar]}})
        await db.stock_moves.delete_many({"ingredient_id": ingredient})
        await db.ingredients.delete_one({"id": ingredient})
        await db.categories.delete_one({"id": prefix})
        await db.products.delete_many({"category_id": prefix})
