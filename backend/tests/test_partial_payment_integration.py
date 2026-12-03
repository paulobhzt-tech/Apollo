"""Integration tests against a real MongoDB replica set (never production data)."""
import asyncio
import uuid

import pytest

pytestmark = pytest.mark.asyncio(loop_scope="session")
from fastapi import HTTPException

from lib.db import PIX_REFERENCE_INDEX, db
from lib.orders import allocate_item_refund, method_totals
from models.schemas import CancelIn, Order, OrderItem, PayIn, Payment, Table
from routers.operations import refund_item
from routers.tables import PartialBillIn, PartialPaymentIn, pay_partial_bill, preview_partial_bill


@pytest.fixture
def scenario():
    prefix = uuid.uuid4().hex
    table = Table(id=f"table-{prefix}", number=777, status="ocupada",
                  order_id=f"open-{prefix}", total=50).model_dump()
    order = Order(id=f"open-{prefix}", number=777, channel="mesa", source="mesa",
                  table_id=table["id"], table_number=777,
                  items=[OrderItem(id=f"item-{prefix}", product_id="test", name="Espetinho",
                                   qty=5, unit_price=10, unit_cost=4)],
                  subtotal=50, total=50).model_dump()
    return table, order


async def test_fractional_split_preserves_the_rounded_bill():
    from lib.orders import compute_subtotal
    from routers.tables import partial_bill_totals

    selected, remaining = partial_bill_totals(
        {"portion": {"qty": 0.6, "unit_price": 0.01}}, {"portion": 0.3},
    )
    assert (selected, remaining) == (0.01, 0.0)

    # Half-cent quantities must reconcile with the full order subtotal.
    items = {"fracionado": {"qty": 0.25, "unit_price": 0.04}}
    selected, remaining = partial_bill_totals(items, {"fracionado": 0.125})
    assert (selected, remaining) == (0, 0.01)
    assert selected + remaining == compute_subtotal({"items": items.values()})


async def test_refund_allocation_excludes_change_and_previous_refunds():
    order = {
        "payments": [{"method": "dinheiro", "amount": 20},
                     {"method": "credito", "brand": "visa", "amount": 9.99}],
        "change": 10,
        "refunds": [{"method": "dinheiro", "amount": 9.98}],
    }
    assert allocate_item_refund(order, 10.01) == {"credito:visa": 9.99, "dinheiro": 0.02}
    with pytest.raises(HTTPException) as error:
        allocate_item_refund(order, 10.02)
    assert error.value.status_code == 409


async def test_mixed_item_refund_restores_stock_and_only_the_fiado_refunded(monkeypatch):
    monkeypatch.setenv("APOLLO_CASH_MODE", "shared")
    actor = {"id": "refund-admin", "name": "Gerente fictício", "role": "admin"}
    ingredient_id = uuid.uuid4().hex
    recipe = [{"ingredient_id": ingredient_id, "qty": 0.25}]
    order = Order(number=778, channel="mesa", source="mesa", status="pago", subtotal=10, total=10,
                  items=[OrderItem(product_id="refund-product", name="Combo", qty=1, unit_price=8, stock_recipe=recipe),
                         OrderItem(product_id="refund-product", name="Extra", qty=1, unit_price=2, stock_recipe=recipe)],
                  payments=[Payment(method="dinheiro", amount=12), Payment(method="fiado", amount=3)],
                  change=5, fiado_customer_id=uuid.uuid4().hex).model_dump()
    await db.orders.insert_one(order)
    customer_id = order["fiado_customer_id"]
    try:
        await db.ingredients.insert_one({"id": ingredient_id, "name": "Insumo fictício", "stock": 1})
        await db.fiado_customers.insert_one({"id": customer_id, "name": "Cliente fictício", "balance": 3})
        body = CancelIn(reason="Devolução fictícia")
        first = await refund_item(order["id"], order["items"][0]["id"], body, actor)
        assert first["total"] == 2
        assert first["refunded_total"] == 8
        assert {(r["method"], r["amount"]) for r in first["refunds"]} == {("dinheiro", 7), ("fiado", 1)}
        assert method_totals([first]) == {"dinheiro": 0, "fiado": 2}
        assert (await db.fiado_customers.find_one({"id": customer_id}))["balance"] == 2
        assert (await db.ingredients.find_one({"id": ingredient_id}))["stock"] == 1.25
        with pytest.raises(HTTPException) as repeated:
            await refund_item(order["id"], order["items"][0]["id"], body, actor)
        assert repeated.value.status_code == 404
        final = await refund_item(order["id"], order["items"][1]["id"], body, actor)
        assert final["status"] == "cancelado"
        assert final["refunded_total"] == 10
        assert method_totals([final]) == {"dinheiro": 0, "fiado": 0}
        assert (await db.fiado_customers.find_one({"id": customer_id}))["balance"] == 0
        assert (await db.ingredients.find_one({"id": ingredient_id}))["stock"] == 1.5
        assert await db.stock_moves.count_documents({"ingredient_id": ingredient_id, "type": "estorno"}) == 2
        moves = await db.customer_moves.find({"customer_id": customer_id}).to_list(3)
        assert [(move["type"], move["amount"]) for move in moves] == [("estorno", 1), ("estorno", 2)]
    finally:
        await db.orders.delete_one({"id": order["id"]})
        await db.fiado_customers.delete_one({"id": customer_id})
        await db.customer_moves.delete_many({"customer_id": customer_id})
        await db.stock_moves.delete_many({"ingredient_id": ingredient_id})
        await db.ingredients.delete_one({"id": ingredient_id})


async def test_partial_payment_replay_and_cash_reconciliation(scenario):
    table, order = scenario
    cash_id = "cash-" + uuid.uuid4().hex
    await db.tables.insert_one(table)
    await db.orders.insert_one(order)
    await db.cash_sessions.insert_one({"id": cash_id, "status": "aberto"})
    try:
        body = PartialPaymentIn(
            quantities={order["items"][0]["id"]: 2},
            client_ref="partial-" + uuid.uuid4().hex,
            payment=PayIn(payments=[Payment(method="dinheiro", amount=25)],
                          discount=2, service_pct=10, emit_invoice=False))
        stale_quote = body.model_copy(update={"expected_remaining_subtotal": 31.0})
        with pytest.raises(HTTPException) as stale_error:
            await pay_partial_bill(table["id"], stale_quote, {})
        assert stale_error.value.status_code == 409
        assert await db.orders.count_documents({"parent_order_id": order["id"]}) == 0
        assert (await db.orders.find_one({"id": order["id"]}))["total"] == 50

        body = body.model_copy(update={"expected_remaining_subtotal": 30.0})
        result = await pay_partial_bill(table["id"], body, {})
        paid = result["order"]
        assert paid["status"] == "pago"
        assert paid["subtotal"] == 20
        assert paid["discount"] == 2
        assert paid["service_fee"] == 2
        assert paid["total"] == 20
        assert paid["change"] == 5
        assert paid["cmv"] == 8
        assert method_totals([paid])["dinheiro"] == 20
        remaining = await db.orders.find_one({"id": order["id"]})
        assert remaining["status"] == "aberto"
        assert remaining["items"][0]["qty"] == 3
        assert remaining["total"] == 30
        assert (await db.tables.find_one({"id": table["id"]}))["order_id"] == order["id"]
        replay = await pay_partial_bill(table["id"], body, {})
        assert replay["order"]["id"] == paid["id"]
        assert await db.orders.count_documents({"client_ref": body.client_ref}) == 1
        assert (await db.orders.find_one({"id": order["id"]}))["total"] == 30
        changed = body.model_copy(update={"quantities": {order["items"][0]["id"]: 1}})
        with pytest.raises(HTTPException) as changed_error:
            await pay_partial_bill(table["id"], changed, {})
        assert changed_error.value.status_code == 409
        with pytest.raises(HTTPException) as wrong_table:
            await pay_partial_bill("other-table", body, {})
        assert wrong_table.value.status_code == 409
        # Attempt to pay more than the remaining quantity: no new sale.
        body2 = PartialPaymentIn(quantities={order["items"][0]["id"]: 4},
                                 client_ref="partial-" + uuid.uuid4().hex,
                                 payment=PayIn(payments=[Payment(method="pix", amount=40, details={
                                     "reference": uuid.uuid4().hex, "pix_received": True,
                                 })], emit_invoice=False))
        with pytest.raises(HTTPException) as err:
            await pay_partial_bill(table["id"], body2, {})
        assert err.value.status_code == 400
        assert await db.orders.count_documents({"parent_order_id": order["id"]}) == 1
    finally:
        await db.orders.delete_many({"$or": [{"id": order["id"]}, {"parent_order_id": order["id"]}]})
        await db.tables.delete_one({"id": table["id"]})
        await db.cash_sessions.delete_one({"id": cash_id})


async def test_partial_fiado_records_one_debt_and_reverses_it_with_receipt(scenario):
    table, order = scenario
    cash_id, customer_id = uuid.uuid4().hex, uuid.uuid4().hex
    actor = {"id": "fictitious-admin", "name": "Caixa fictício", "role": "admin"}
    await db.tables.insert_one(table)
    await db.orders.insert_one(order)
    try:
        await db.cash_sessions.insert_one({"id": cash_id, "status": "aberto", "opened_by_id": actor["id"]})
        await db.fiado_customers.insert_one({"id": customer_id, "name": "Cliente fictício", "balance": 0, "credit_limit": 10})
        body = PartialPaymentIn(
            quantities={order["items"][0]["id"]: 2},
            client_ref="partial-" + uuid.uuid4().hex,
            payment=PayIn(payments=[Payment(method="dinheiro", amount=9), Payment(method="fiado", amount=11)],
                          fiado_customer_id=customer_id, emit_invoice=False))
        with pytest.raises(HTTPException, match="Limite de crédito"):
            await pay_partial_bill(table["id"], body, actor)
        assert (await db.orders.find_one({"id": order["id"]}))["total"] == 50
        assert await db.customer_moves.count_documents({"customer_id": customer_id}) == 0

        body.payment.payments = [Payment(method="dinheiro", amount=10), Payment(method="fiado", amount=10)]
        receipt = (await pay_partial_bill(table["id"], body, actor))["order"]
        assert receipt["fiado_customer_id"] == customer_id
        assert receipt["parent_order_id"] == order["id"]
        assert (await db.orders.find_one({"id": order["id"]}))["total"] == 30
        assert (await pay_partial_bill(table["id"], body, actor))["order"]["id"] == receipt["id"]
        purchase = await db.customer_moves.find_one({"customer_id": customer_id, "type": "compra"})
        assert purchase["amount"] == 10 and purchase["order_number"] == receipt["number"]
        assert purchase["operator_id"] == actor["id"]
        assert await db.customer_moves.count_documents({"customer_id": customer_id}) == 1
        assert (await db.fiado_customers.find_one({"id": customer_id}))["balance"] == 10

        reversed_receipt = await refund_item(receipt["id"], receipt["items"][0]["id"],
                                             CancelIn(reason="Estorno fictício"), actor)
        assert method_totals([reversed_receipt]) == {"dinheiro": 0, "fiado": 0}
        assert (await db.fiado_customers.find_one({"id": customer_id}))["balance"] == 0
        assert (await db.orders.find_one({"id": order["id"]}))["total"] == 30
    finally:
        await db.orders.delete_many({"$or": [{"id": order["id"]}, {"parent_order_id": order["id"]}]})
        await db.tables.delete_one({"id": table["id"]})
        await db.cash_sessions.delete_one({"id": cash_id})
        await db.fiado_customers.delete_one({"id": customer_id})
        await db.customer_moves.delete_many({"customer_id": customer_id})


@pytest.mark.parametrize("changed", ["expected_order_id", "expected_subtotal", "expected_revision"])
async def test_partial_payment_rejects_stale_preview_and_records_shared_payer(scenario, changed):
    table, order = scenario
    table["customers"] = ["Paula"]
    cash_id = "cash-" + uuid.uuid4().hex
    await db.tables.insert_one(table)
    await db.orders.insert_one(order)
    await db.cash_sessions.insert_one({"id": cash_id, "status": "aberto"})
    try:
        quantities = {order["items"][0]["id"]: 2}
        quote = await preview_partial_bill(table["id"], PartialBillIn(quantities=quantities), {})
        body = PartialPaymentIn(
            quantities=quantities, customer_name="Paula", client_ref="partial-" + uuid.uuid4().hex,
            expected_order_id=quote["order_id"], expected_subtotal=quote["subtotal"],
            expected_revision=quote["revision"],
            payment=PayIn(payments=[Payment(method="dinheiro", amount=20)], emit_invoice=False),
        )
        wrong = {"expected_order_id": "another-order", "expected_subtotal": 19.99}
        stale = body
        if changed == "expected_revision":
            await db.orders.update_one({"id": order["id"]}, {"$set": {"items.0.customer_name": "Paula"}})
        else:
            stale = body.model_copy(update={changed: wrong[changed]})
        with pytest.raises(HTTPException, match="Calcule a divisão novamente") as error:
            await pay_partial_bill(table["id"], stale, {})
        assert error.value.status_code == 409
        assert await db.orders.count_documents({"client_ref": body.client_ref}) == 0
        refreshed = await preview_partial_bill(table["id"], PartialBillIn(quantities=quantities), {})
        assert refreshed["subtotal"] == quote["subtotal"]
        body = body.model_copy(update={"expected_revision": refreshed["revision"]})
        result = await pay_partial_bill(table["id"], body, {})
        assert result["order"]["customer"]["name"] == "Paula"
        replay = await pay_partial_bill(table["id"], body, {})
        assert replay["order"]["id"] == result["order"]["id"]
    finally:
        await db.orders.delete_many({"$or": [{"id": order["id"]}, {"parent_order_id": order["id"]}]})
        await db.tables.delete_one({"id": table["id"]})
        await db.cash_sessions.delete_one({"id": cash_id})


@pytest.mark.asyncio(loop_scope="session")
async def test_concurrent_partial_payments_cannot_oversell(scenario):
    await db.orders.create_index("manual_pix_references", name=PIX_REFERENCE_INDEX, unique=True, sparse=True)
    table, order = scenario
    cash_id = "cash-" + uuid.uuid4().hex
    await db.tables.insert_one(table)
    await db.orders.insert_one(order)
    await db.cash_sessions.insert_one({"id": cash_id, "status": "aberto"})
    try:
        def request():
            return PartialPaymentIn(quantities={order["items"][0]["id"]: 4},
                                    client_ref="partial-" + uuid.uuid4().hex,
                                    payment=PayIn(payments=[Payment(method="pix", amount=40, details={
                                        "reference": uuid.uuid4().hex, "pix_received": True,
                                    })], emit_invoice=False))
        results = await asyncio.gather(pay_partial_bill(table["id"], request(), {}),
                                       pay_partial_bill(table["id"], request(), {}),
                                       return_exceptions=True)
        successes = [r for r in results if isinstance(r, dict)]
        assert len(successes) == 1, results
        assert await db.orders.count_documents({"parent_order_id": order["id"]}) == 1
        remaining = await db.orders.find_one({"id": order["id"]})
        assert remaining["items"][0]["qty"] == 1
        assert remaining["total"] == 10
    finally:
        await db.orders.delete_many({"$or": [{"id": order["id"]}, {"parent_order_id": order["id"]}]})
        await db.tables.delete_one({"id": table["id"]})
        await db.cash_sessions.delete_one({"id": cash_id})


async def test_pix_reference_is_unique_across_cashiers_and_survives_replay(monkeypatch):
    from fastapi import FastAPI, Header
    from httpx import ASGITransport, AsyncClient
    from lib.auth import current_user
    from routers.operations import router

    if not db.name.startswith("apollo_partial_ci"):
        pytest.skip("O cenário usa um banco descartável")
    monkeypatch.setenv("APOLLO_CASH_MODE", "operator")
    prefix = "pix-" + uuid.uuid4().hex
    product = {"id": prefix, "name": "Espetinho fictício", "active": True,
               "category_id": prefix, "price": 10}
    actor_ids = [prefix + "-a", prefix + "-b"]
    cash_ids = [actor + "-cash" for actor in actor_ids]
    legacy_id = prefix + "-legacy"
    await db.orders.create_index("manual_pix_references", name=PIX_REFERENCE_INDEX, unique=True, sparse=True)
    await db.products.insert_one(product)
    await db.cash_sessions.insert_many([
        {"id": cash_id, "opened_by_id": actor, "status": "aberto"}
        for cash_id, actor in zip(cash_ids, actor_ids)
    ])
    await db.orders.insert_one({"id": legacy_id, "status": "cancelado", "payments": [
        {"method": "pix", "amount": 10, "details": {"reference": " " + legacy_id.upper() + " ", "pix_received": True}},
    ]})
    app = FastAPI()
    app.include_router(router)

    async def fixture_actor(x_actor: str = Header()):
        return {"id": x_actor, "name": "Operador fictício", "role": "caixa"}

    app.dependency_overrides[current_user] = fixture_actor

    def payload(client_ref, reference):
        return {"client_ref": client_ref, "items": [{"product_id": prefix, "qty": 1}],
                "payments": [{"method": "pix", "amount": 10, "details": {
                    "reference": reference, "pix_received": True,
                }}], "emit_invoice": False, "send_to_kitchen": False}

    try:
        async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as client:
            attempts = [payload(actor_ids[0], prefix), payload(actor_ids[1], " " + prefix.upper() + " ")]

            async def pay(index, body):
                return await client.post("/pdv/sale", json=body, headers={"X-Actor": actor_ids[index]})

            results = await asyncio.gather(*(pay(index, body) for index, body in enumerate(attempts)))
            assert sorted(result.status_code for result in results) == [200, 409]
            winner = next(index for index, result in enumerate(results) if result.status_code == 200)
            receipt_id = results[winner].json()["order"]["id"]
            replay = await pay(winner, attempts[winner])
            assert replay.status_code == 200
            assert replay.json()["order"]["id"] == receipt_id
            changed = await pay(winner, payload(actor_ids[winner], prefix + "-changed"))
            assert changed.status_code == 422
            assert await db.orders.count_documents({"manual_pix_references": prefix}) == 1
            assert await db.orders.count_documents({"client_ref": {"$in": actor_ids}}) == 1

            historical = await pay(0, payload(prefix + "-history-attempt", legacy_id))
            assert historical.status_code == 409
            independent = await pay(1, payload(prefix + "-second", prefix + "-second"))
            assert independent.status_code == 200
    finally:
        await db.orders.delete_many({"$or": [{"id": legacy_id}, {"client_ref": {"$regex": "^" + prefix}}]})
        await db.products.delete_one({"id": prefix})
        await db.cash_sessions.delete_many({"id": {"$in": cash_ids}})


async def test_shared_register_refunds_reconcile_in_the_receiving_shift(monkeypatch):
    from fastapi import FastAPI
    from httpx import ASGITransport, AsyncClient
    from lib.auth import current_user
    from routers.operations import router

    if not db.name.startswith("apollo_partial_ci"):
        pytest.skip("O cenário usa um banco descartável")
    monkeypatch.setenv("APOLLO_CASH_MODE", "shared")
    operator = {"id": "turnos-" + uuid.uuid4().hex, "name": "Caixa fictício", "role": "admin"}
    app = FastAPI()
    app.include_router(router)
    app.dependency_overrides[current_user] = lambda: operator
    order = Order(number=771, channel="balcao", source="pdv", status="pago", subtotal=15, total=15,
                  items=[OrderItem(product_id=operator["id"], name="Espetinho", qty=1, unit_price=5),
                         OrderItem(product_id=operator["id"], name="Porção", qty=1, unit_price=10)],
                  payments=[Payment(method="dinheiro", amount=15)]).model_dump()
    cash_ids = []
    keys = [uuid.uuid4().hex for _ in range(2)]

    async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as client:
        async def post(path, payload, headers=None):
            response = await client.post(path, json=payload, headers=headers)
            assert response.is_success, response.text
            return response.json()

        try:
            original = await post("/cash/open", {"opening_amount": 100})
            cash_ids.append(original["id"])
            await db.orders.insert_one({**order, "cash_session_id": original["id"]})
            closed = await post("/cash/close", {"counted_amount": 115, "expected_session_id": original["id"]})
            assert closed["difference"] == 0
            assert closed["totals_by_method"] == {"dinheiro": 15}

            refund_path = f"/orders/{order['id']}/items/{order['items'][0]['id']}/refund"
            refund_reason = {"reason": "Devolução fictícia"}
            rejected = await client.post(refund_path, json=refund_reason)
            assert rejected.status_code == 409
            assert (await db.orders.find_one({"id": order["id"]}))["total"] == 15
            receiving = await post("/cash/open", {"opening_amount": 100})
            cash_ids.append(receiving["id"])

            refund_headers = {"Idempotency-Key": keys[0]}
            partial = await post(refund_path, refund_reason, refund_headers)
            replay = await post(refund_path, refund_reason, refund_headers)
            assert partial == replay
            assert partial["total"] == 10
            assert partial["refunded_total"] == 5
            current = (await client.get("/cash/current")).json()
            assert current["expected_cash"] == 95
            assert current["totals_by_method"] == {"dinheiro": -5}

            await post(f"/orders/{order['id']}/cancel", refund_reason, {"Idempotency-Key": keys[1]})
            result = await post("/cash/close", {"counted_amount": 85, "expected_session_id": receiving["id"]})
            assert result["difference"] == 0
            assert result["totals_by_method"] == {"dinheiro": -15}
            assert len(result["refund_adjustments"]) == 2
            assert all(entry["source_cash_session_id"] == original["id"] for entry in result["refund_adjustments"])
            historical = (await client.get("/cash/history")).json()
            assert next(entry for entry in historical if entry["id"] == original["id"]) == closed
        finally:
            await db.orders.delete_one({"id": order["id"]})
            await db.cash_sessions.delete_many({"id": {"$in": cash_ids}})
            await db.cash_adjustments.delete_many({"order_id": order["id"]})
            await db.operation_receipts.delete_many({"actor_id": operator["id"]})


async def test_shared_shift_close_observes_legacy_fiado_receipt(monkeypatch):
    from fastapi import FastAPI
    from httpx import ASGITransport, AsyncClient
    from lib.auth import current_user
    from models.schemas import FiadoCustomer
    from routers import fiado, operations

    if not db.name.startswith("apollo_partial_ci"):
        pytest.skip("O cenário usa um banco descartável")
    monkeypatch.setenv("APOLLO_CASH_MODE", "shared")
    monkeypatch.delenv("APOLLO_REQUIRE_OPERATION_KEYS", raising=False)
    operator = {"id": "fiado-" + uuid.uuid4().hex, "name": "Caixa fictício", "role": "caixa"}
    customer = FiadoCustomer(id=operator["id"], name="Cliente fictício", balance=10).model_dump()
    await db.fiado_customers.insert_one(customer)
    app = FastAPI()
    app.include_router(fiado.router)
    app.include_router(operations.router)
    app.dependency_overrides[current_user] = lambda: operator
    publishing = asyncio.Event()
    resume_receipt = asyncio.Event()
    claiming_close = asyncio.Event()
    publish = fiado.publish_customer_move
    claim = operations.claim_cash

    async def pause_publication(move, *, session=None):
        publishing.set()
        await resume_receipt.wait()
        await publish(move, session=session)

    async def observe_close(cash, *, session=None):
        claiming_close.set()
        await claim(cash, session=session)

    monkeypatch.setattr(fiado, "publish_customer_move", pause_publication)
    monkeypatch.setattr(operations, "claim_cash", observe_close)
    cash_id = None
    pending = []
    try:
        async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as client:
            opened = await client.post("/cash/open", json={"opening_amount": 100})
            assert opened.status_code == 200, opened.text
            cash_id = opened.json()["id"]
            close_body = {"counted_amount": 100, "expected_session_id": cash_id,
                          "expected_financial_revision": opened.json()["financial_revision"]}
            path = f"/customers/{customer['id']}/receive"
            receipt_body = {"client_ref": uuid.uuid4().hex, "amount": 10, "method": "dinheiro"}

            receipt = asyncio.create_task(client.post(path, json=receipt_body))
            pending.append(receipt)
            await asyncio.wait_for(publishing.wait(), timeout=5)
            # A second observer must see neither side of an uncommitted receipt.
            assert (await db.fiado_customers.find_one({"id": customer["id"]}))["balance"] == 10
            assert await db.customer_moves.count_documents({"customer_id": customer["id"]}) == 0

            closing = asyncio.create_task(client.post("/cash/close", json=close_body))
            pending.append(closing)
            await asyncio.wait_for(claiming_close.wait(), timeout=5)
            resume_receipt.set()
            paid, stale = await asyncio.wait_for(asyncio.gather(receipt, closing), timeout=10)
            assert paid.status_code == 200, paid.text
            assert paid.json()["balance"] == 0
            assert stale.status_code == 409, stale.text

            current = (await client.get("/cash/current")).json()
            assert current["expected_cash"] == 110
            close_body.update(counted_amount=110, expected_financial_revision=current["financial_revision"])
            closed = await client.post("/cash/close", json=close_body)
            assert closed.status_code == 200, closed.text
            assert closed.json()["difference"] == 0
            assert closed.json()["totals_by_method"] == {"dinheiro": 10}
            replay = await client.post(path, json=receipt_body)
            assert replay.status_code == 200, replay.text
            assert await db.customer_moves.count_documents({"customer_id": customer["id"]}) == 1
    finally:
        resume_receipt.set()
        await asyncio.gather(*pending, return_exceptions=True)
        await db.customer_moves.delete_many({"customer_id": customer["id"]})
        await db.fiado_customers.delete_one({"id": customer["id"]})
        await db.cash_sessions.delete_one({"id": cash_id})


async def test_two_cashiers_settle_separate_shares_after_requoting(scenario, monkeypatch):
    monkeypatch.setenv("APOLLO_CASH_MODE", "operator")
    table, order = scenario
    actors = [{"id": f"{order['id']}-{index}", "name": f"Caixa fictício {index}"}
              for index in (1, 2)]
    cash_ids = [f"cash-{actor['id']}" for actor in actors]
    await db.tables.insert_one(table)
    await db.orders.insert_one(order)
    await db.cash_sessions.insert_many([
        {"id": cash_id, "status": "aberto", "opened_by_id": actor["id"]}
        for cash_id, actor in zip(cash_ids, actors)
    ])
    try:
        quantities = {order["items"][0]["id"]: 2}
        selection = PartialBillIn(quantities=quantities)
        quote = await preview_partial_bill(table["id"], selection, actors[0])
        bodies = [
            PartialPaymentIn(
                quantities=quantities, client_ref=f"partial-{actor['id']}",
                expected_order_id=quote["order_id"], expected_revision=quote["revision"],
                payment=PayIn(payments=[Payment(method="dinheiro", amount=20)], emit_invoice=False),
            )
            for actor in actors
        ]
        results = await asyncio.gather(*(
            pay_partial_bill(table["id"], body, actor) for body, actor in zip(bodies, actors)
        ), return_exceptions=True)
        conflicts = [index for index, result in enumerate(results) if isinstance(result, HTTPException)]
        assert len(conflicts) == 1, results
        loser = conflicts[0]
        assert results[loser].status_code == 409
        assert results[1 - loser]["order"]["cash_session_id"] == cash_ids[1 - loser]
        fresh_quote = await preview_partial_bill(table["id"], selection, actors[loser])
        fresh = bodies[loser].model_copy(update={"expected_revision": fresh_quote["revision"]})
        second = await pay_partial_bill(table["id"], fresh, actors[loser])
        assert second["order"]["cash_session_id"] == cash_ids[loser]
        replay = await pay_partial_bill(table["id"], fresh, actors[loser])
        assert replay["order"]["id"] == second["order"]["id"]
        receipts = await db.orders.find({"parent_order_id": order["id"]}).to_list(3)
        assert len(receipts) == 2
        assert method_totals(receipts)["dinheiro"] == 40
        remaining = await db.orders.find_one({"id": order["id"]})
        assert remaining["total"] == 10
    finally:
        await db.orders.delete_many({"$or": [{"id": order["id"]}, {"parent_order_id": order["id"]}]})
        await db.tables.delete_one({"id": table["id"]})
        await db.cash_sessions.delete_many({"id": {"$in": cash_ids}})


async def test_concurrent_purchases_and_transaction_rollback(monkeypatch):
    from models.schemas import PurchaseIn
    from routers import catalog

    if (db.name not in {"apollo_partial_payment_ci", "apollo_partial_ci"}
            and not db.name.startswith("apollo_partial_ci_")):
        pytest.skip("Compra concorrente exige o banco descartável da CI")
    prefix = "purchase-test-" + uuid.uuid4().hex
    supplier_id = f"{prefix}-supplier"
    ingredient_id = f"{prefix}-ingredient"
    await db.suppliers.insert_one({"id": supplier_id, "name": "Fornecedor fictício"})
    await db.ingredients.insert_one({"id": ingredient_id, "name": "Insumo fictício",
                                    "unit": "kg", "stock": 1, "cost_per_unit": 10})
    actor = {"id": prefix, "name": "Operador fictício"}

    def purchase(ref, qty, cost):
        return PurchaseIn(supplier_id=supplier_id, ingredient_id=ingredient_id,
                          qty=qty, unit_cost=cost, client_ref=f"{prefix}-{ref}")

    try:
        first = purchase("first", 500, 0.02).model_copy(update={"input_unit": "g"})
        second = purchase("second", 1, 10).model_copy(update={"input_unit": "caixa", "package_qty": 0.5})
        result = await asyncio.gather(catalog.register_purchase(first, actor),
                                      catalog.register_purchase(first, actor),
                                      catalog.register_purchase(second, actor))
        assert result[0]["id"] == result[1]["id"] != result[2]["id"]
        assert (result[0]["qty"], result[0]["unit_cost"], result[0]["total_cost"]) == (0.5, 20, 10)
        assert (result[0]["input_unit"], result[0]["input_qty"], result[0]["input_unit_cost"]) == ("g", 500, 0.02)
        with pytest.raises(HTTPException) as conflict:
            await catalog.register_purchase(purchase("first", 0.5, 20), actor)
        assert conflict.value.status_code == 409
        ingredient = await db.ingredients.find_one({"id": ingredient_id})
        assert ingredient["stock"] == 2
        assert ingredient["cost_per_unit"] == pytest.approx(15, abs=0.0001)
        assert await db.purchases.count_documents({"ingredient_id": ingredient_id}) == 2
        assert await db.stock_moves.count_documents({"ingredient_id": ingredient_id}) == 2

        original = catalog.apply_purchase
        async def fail_after_write(*args, **kwargs):
            await original(*args, **kwargs)
            raise RuntimeError("Falha fictícia após as gravações")

        monkeypatch.setattr(catalog, "apply_purchase", fail_after_write)
        with pytest.raises(RuntimeError, match="Falha fictícia"):
            await catalog.register_purchase(purchase("rollback", 1, 30), actor)
        ingredient = await db.ingredients.find_one({"id": ingredient_id})
        assert ingredient["stock"] == 2
        assert await db.purchases.count_documents({"ingredient_id": ingredient_id}) == 2
        assert await db.stock_moves.count_documents({"ingredient_id": ingredient_id}) == 2
    finally:
        await db.stock_moves.delete_many({"ingredient_id": ingredient_id})
        await db.purchases.delete_many({"ingredient_id": ingredient_id})
        await db.ingredients.delete_one({"id": ingredient_id})
        await db.suppliers.delete_one({"id": supplier_id})


async def test_counter_payment_rolls_back_on_insufficient_stock_and_retries(monkeypatch):
    from models.schemas import CancelIn, QuickSaleIn
    from routers import operations
    from lib.orders import now

    if (db.name not in {"apollo_partial_payment_ci", "apollo_partial_ci"}
            and not db.name.startswith("apollo_partial_ci_")):
        pytest.skip("Venda transacional exige a réplica descartável da CI")
    prefix = "counter-stock-" + uuid.uuid4().hex
    product_id = prefix + "-product"
    ingredient_id = prefix + "-ingredient"
    cash_id = prefix + "-cash"
    actor = {"id": prefix, "name": "Caixa fictício", "role": "admin"}
    await db.orders.create_index("client_ref", unique=True,
                                 partialFilterExpression={"client_ref": {"$type": "string"}})
    await db.ingredients.insert_one({"id": ingredient_id, "name": "Teste", "stock": 0,
                                    "unit": "kg", "cost_per_unit": 2})
    await db.products.insert_one({"id": product_id, "name": "Produto fictício", "active": True,
                                 "category_id": prefix, "price": 20, "sale_unit": "kg",
                                 "recipe": [{"ingredient_id": ingredient_id, "qty": 1}]})
    await db.cash_sessions.insert_one({"id": cash_id, "status": "aberto"})
    body = QuickSaleIn(client_ref=prefix, items=[{"product_id": product_id, "qty": 0.25}, {"product_id": product_id, "qty": 0.25}],
                       payments=[{"method": "dinheiro", "amount": 10}], emit_invoice=False, send_to_kitchen=False)
    try:
        with pytest.raises(HTTPException) as error:
            await operations.quick_sale(body, actor)
        assert error.value.status_code == 409
        assert await db.orders.count_documents({"client_ref": prefix}) == 0
        assert await db.stock_moves.count_documents({"ingredient_id": ingredient_id}) == 0

        await db.ingredients.update_one({"id": ingredient_id}, {"$set": {"stock": 1}})
        await db.purchases.insert_one({"id": prefix + "-lot", "ingredient_id": ingredient_id,
                                       "remaining_qty": 0.75, "expiry_date": "2099-01-01", "created_at": now()})
        body.expected_subtotal_cents = 1000
        await db.products.update_one({"id": product_id}, {"$set": {"price": 18}})
        with pytest.raises(HTTPException) as stale:
            await operations.quick_sale(body, actor)
        assert stale.value.status_code == 400
        assert stale.value.detail["code"] == "counter_subtotal_changed"
        assert await db.orders.count_documents({"client_ref": prefix}) == 0
        assert await db.stock_moves.count_documents({"ingredient_id": ingredient_id}) == 0

        await db.products.update_one({"id": product_id}, {"$set": {"price": 20}})
        paid = await operations.quick_sale(body, actor)
        await db.products.update_one({"id": product_id}, {"$set": {"price": 18}})
        replay = await operations.quick_sale(body, actor)
        assert replay["order"]["total"] == 10
        assert paid["order"]["id"] == replay["order"]["id"]
        assert replay["order"]["stock_completion"] == "complete"
        assert (await db.ingredients.find_one({"id": ingredient_id}))["stock"] == 0.5
        assert await db.stock_moves.count_documents({"ingredient_id": ingredient_id}) == 1
        order = paid["order"]
        lot = await db.purchases.find_one({"id": prefix + "-lot"})
        assert lot["remaining_qty"] == 0.25
        original = operations.move_stock

        async def fail_after_stock(*args, **kwargs):
            await original(*args, **kwargs)
            raise RuntimeError("falha fictícia de estorno")

        with monkeypatch.context() as patch:
            patch.setattr(operations, "move_stock", fail_after_stock)
            with pytest.raises(RuntimeError, match="falha fictícia"):
                await operations.refund_item(order["id"], order["items"][0]["id"],
                                             CancelIn(reason="teste de rollback"), actor)
        assert (await db.purchases.find_one({"id": prefix + "-lot"}))["remaining_qty"] == 0.25
        assert (await db.orders.find_one({"id": order["id"]}))["refunds"] == []
        await operations.refund_item(order["id"], order["items"][0]["id"],
                                     CancelIn(reason="estorno parcial fictício"), actor)
        assert (await db.purchases.find_one({"id": prefix + "-lot"}))["remaining_qty"] == 0.5
        await operations.cancel_order(order["id"], CancelIn(reason="estorno total fictício"), actor)
        assert (await db.purchases.find_one({"id": prefix + "-lot"}))["remaining_qty"] == 0.75
        assert (await db.ingredients.find_one({"id": ingredient_id}))["stock"] == 1
    finally:
        await db.lot_consumptions.delete_many({"ingredient_id": ingredient_id})
        await db.purchases.delete_many({"ingredient_id": ingredient_id})
        await db.orders.delete_many({"client_ref": prefix})
        await db.stock_moves.delete_many({"ingredient_id": ingredient_id})
        await db.cash_sessions.delete_one({"id": cash_id})
        await db.products.delete_one({"id": product_id})
        await db.ingredients.delete_one({"id": ingredient_id})


async def test_delivery_stock_failure_rolls_back_and_concurrent_retry_is_idempotent(monkeypatch):
    from unittest.mock import AsyncMock

    from models.schemas import DeliveryStatusIn
    from routers import operations

    order = Order(number=779, channel="delivery", source="cardapio", delivery_status="pendente").model_dump()
    await db.orders.insert_one(dict(order))
    async def ticket(delivery, items, *, session):
        await db.kitchen_tickets.insert_one({"id": f"ticket-{delivery['id']}", "order_id": delivery["id"]}, session=session)

    stock = AsyncMock(side_effect=HTTPException(409, "Estoque fictício insuficiente"))
    monkeypatch.setattr(operations, "create_ticket", ticket)
    monkeypatch.setattr(operations, "move_stock", stock)
    actor = {"id": "test", "name": "Caixa de teste"}
    body = DeliveryStatusIn(status="aceito")
    try:
        with pytest.raises(HTTPException, match="Estoque fictício insuficiente"):
            await operations.delivery_status(order["id"], body, actor)
        saved = await db.orders.find_one({"id": order["id"]})
        assert saved["delivery_status"] == "pendente"
        assert saved.get("stock_completion") != "pending"
        assert await db.kitchen_tickets.count_documents({"order_id": order["id"]}) == 0
        stock.side_effect = None
        stock.reset_mock()
        accepted = await asyncio.gather(*(operations.delivery_status(order["id"], body, actor) for _ in range(2)))
        assert [row["stock_completion"] for row in accepted] == ["complete", "complete"]
        stock.assert_awaited_once()
        assert await db.kitchen_tickets.count_documents({"order_id": order["id"]}) == 1
    finally:
        await db.kitchen_tickets.delete_many({"order_id": order["id"]})
        await db.orders.delete_one({"id": order["id"]})


async def test_lot_count_rolls_back_if_audit_write_fails(monkeypatch):
    from types import SimpleNamespace
    from unittest.mock import AsyncMock

    from models.schemas import LotCountIn
    from routers import catalog

    if (db.name not in {"apollo_partial_payment_ci", "apollo_partial_ci"}
            and not db.name.startswith("apollo_partial_ci_")):
        pytest.skip("Conferência de lote exige o banco descartável replicado da CI")
    prefix = uuid.uuid4().hex
    ingredient_id, lot_id = f"lot-ingredient-{prefix}", f"lot-count-{prefix}"
    await db.ingredients.insert_one({"id": ingredient_id, "stock": 5})
    await db.purchases.insert_one({"id": lot_id, "ingredient_id": ingredient_id, "remaining_qty": 5})
    body = LotCountIn(purchase_id=lot_id, counted_qty=3)
    try:
        fake_counts = SimpleNamespace(insert_one=AsyncMock(side_effect=RuntimeError("Falha de auditoria simulada")))
        with monkeypatch.context() as patch:
            patch.setattr(catalog, "db", SimpleNamespace(
                purchases=db.purchases, ingredients=db.ingredients, inventory_counts=fake_counts,
            ))
            with pytest.raises(RuntimeError, match="Falha de auditoria"):
                await catalog.count_purchase_lot(body, {"name": "Operador fictício"})
        assert (await db.ingredients.find_one({"id": ingredient_id}))["stock"] == 5
        assert (await db.purchases.find_one({"id": lot_id}))["remaining_qty"] == 5
        result = await catalog.count_purchase_lot(body, {"name": "Operador fictício"})
        assert result["difference"] == -2
        assert (await db.ingredients.find_one({"id": ingredient_id}))["stock"] == 3
        assert (await db.purchases.find_one({"id": lot_id}))["remaining_qty"] == 3
        assert await db.inventory_counts.count_documents({"purchase_id": lot_id}) == 1
    finally:
        await db.inventory_counts.delete_many({"purchase_id": lot_id})
        await db.purchases.delete_one({"id": lot_id})
        await db.ingredients.delete_one({"id": ingredient_id})


@pytest.mark.parametrize("pending_ticket", [False, True])
async def test_last_partial_receipt_finishes_only_when_production_allows(scenario, monkeypatch, pending_ticket):
    from routers.tables import release_table

    monkeypatch.setenv("APOLLO_CASH_MODE", "shared")
    table, order = scenario
    actor = {"id": "partial-close", "name": "Caixa fictício", "role": "caixa"}
    cash_id = f"cash-{order['id']}"
    await db.tables.insert_one(table)
    await db.orders.insert_one(order)
    await db.cash_sessions.insert_one({"id": cash_id, "status": "aberto"})
    if pending_ticket:
        await db.kitchen_tickets.insert_one({"order_id": order["id"], "status": "pronto"})
    try:
        items = {order["items"][0]["id"]: 5}
        quote = await preview_partial_bill(table["id"], PartialBillIn(quantities=items), actor)
        body = PartialPaymentIn(
            quantities=items, client_ref=f"partial-close-{order['id']}",
            expected_order_id=order["id"], expected_revision=quote["revision"],
            payment=PayIn(payments=[Payment(method="dinheiro", amount=50)], emit_invoice=False),
        )
        paid = await pay_partial_bill(table["id"], body, actor)
        assert (await pay_partial_bill(table["id"], body, actor))["order"]["id"] == paid["order"]["id"]
        if pending_ticket:
            assert (await db.tables.find_one({"id": table["id"]}))["order_id"] == order["id"]
            with pytest.raises(HTTPException) as pending:
                await release_table(table["id"], actor)
            assert pending.value.status_code == 409
            await db.kitchen_tickets.update_one({"order_id": order["id"]}, {"$set": {"status": "entregue"}})
            await release_table(table["id"], actor)
            ticket = await db.kitchen_tickets.find_one({"order_id": order["id"]})
            assert ticket.get("cancelled_at") is None
        state = await db.tables.find_one({"id": table["id"]})
        assert state["status"] == "livre" and state["order_id"] is None and state["total"] == 0
        parent = await db.orders.find_one({"id": order["id"]})
        assert parent["closed_by_partial_payments"] and parent["total"] == 0 and not parent["paid_at"]
        assert parent["audit_events"][-1]["action"] == "table_settled_by_partial_payments"
        assert await db.orders.count_documents({"parent_order_id": order["id"]}) == 1
    finally:
        await db.kitchen_tickets.delete_many({"order_id": order["id"]})
        await db.orders.delete_many({"$or": [{"id": order["id"]}, {"parent_order_id": order["id"]}]})
        await db.tables.delete_one({"id": table["id"]})
        await db.cash_sessions.delete_one({"id": cash_id})
