"""Isolated payment and permission regressions; no live payments or database."""
from copy import deepcopy
from types import SimpleNamespace
from unittest.mock import AsyncMock, Mock

import pytest
from fastapi import HTTPException

from lib import orders
from lib.auth import require
from models.schemas import PayIn, Payment, PaymentDetails


def confirmed_pix(amount):
    return Payment(method="pix", amount=amount,
                   details=PaymentDetails(reference="TESTE-PIX", pix_received=True))


@pytest.fixture
def payment_context(monkeypatch):
    monkeypatch.setenv("APOLLO_CASH_MODE", "shared")
    order = {
        "id": "simulated-order", "number": 1, "status": "aberto",
        "items": [{"qty": 2, "unit_price": 10, "unit_cost": 4},
                  {"qty": 10, "unit_price": 99, "cancelled": True}],
    }
    saved = deepcopy(order)

    async def update(_query, change):
        saved.update(change["$set"])
        return SimpleNamespace(modified_count=1)

    collection = SimpleNamespace(
        update_one=AsyncMock(side_effect=update),
        find_one=AsyncMock(side_effect=lambda query, *_a, **_k: deepcopy(saved) if "id" in query else None),
        index_information=AsyncMock(return_value={orders.PIX_REFERENCE_INDEX: {
            "unique": True, "key": [("manual_pix_references", 1)],
        }}),
    )
    methods = Mock()
    methods.find.return_value.to_list = AsyncMock(return_value=[])
    monkeypatch.setattr(orders, "db", SimpleNamespace(orders=collection, payment_methods=methods))
    monkeypatch.setattr(orders, "current_cash", AsyncMock(return_value={"id": "simulated-cash"}))
    invoice = AsyncMock()
    monkeypatch.setattr(orders, "emit_invoice", invoice)
    return order, collection, methods, invoice


@pytest.mark.asyncio
async def test_cash_payment_reconciles_change_discount_service_and_cost(payment_context):
    order, collection, _, invoice = payment_context
    paid, fiscal = await orders.finalize_payment(order, PayIn(
        payments=[Payment(method="dinheiro", amount=30)], discount=2,
        service_pct=10, emit_invoice=False))
    assert paid["status"] == "pago"
    assert paid["subtotal"] == 20
    assert paid["service_fee"] == 2
    assert paid["total"] == 20
    assert paid["change"] == 10
    assert paid["cmv"] == 8
    assert paid["cash_session_id"] == "simulated-cash"
    assert orders.method_totals([paid])["dinheiro"] == 20
    assert fiscal is None
    invoice.assert_not_awaited()
    collection.update_one.assert_awaited_once()


@pytest.mark.asyncio
async def test_split_simulated_payment_preserves_methods_and_brand(payment_context):
    order, _, _, _ = payment_context
    paid, _ = await orders.finalize_payment(order, PayIn(payments=[
        confirmed_pix(5),
        Payment(method="credito", amount=15, brand="visa"),
    ], emit_invoice=False))
    assert orders.method_totals([paid], with_brand=True) == {"pix": 5, "credito:visa": 15}
    assert paid["change"] == 0


@pytest.mark.asyncio
@pytest.mark.parametrize("payments,discount,expected", [
    ([Payment(method="dinheiro", amount=19)], 0, "insuficiente"),
    ([confirmed_pix(30)], 0, "Troco"),
    ([Payment(method="credito", amount=20)], 0, "bandeira"),
    ([Payment(method="dinheiro", amount=30)], 21, "Desconto"),
])
async def test_invalid_payment_never_writes(payment_context, payments, discount, expected):
    order, collection, _, invoice = payment_context
    with pytest.raises(HTTPException) as exc:
        await orders.finalize_payment(order, PayIn(payments=payments, discount=discount, emit_invoice=False))
    assert exc.value.status_code == 400
    assert expected in exc.value.detail
    collection.update_one.assert_not_awaited()
    invoice.assert_not_awaited()


@pytest.mark.asyncio
@pytest.mark.parametrize(("amounts", "discount"), [
    ([10.004, 9.996], 0),
    ([20], 0.004),
])
async def test_subcent_entries_never_settle(payment_context, amounts, discount):
    order, collection, _, invoice = payment_context
    with pytest.raises(HTTPException, match="centavos"):
        await orders.finalize_payment(order, PayIn(
            payments=[Payment(method="dinheiro", amount=amount) for amount in amounts],
            discount=discount, emit_invoice=False,
        ))
    collection.update_one.assert_not_awaited()
    invoice.assert_not_awaited()


@pytest.mark.asyncio
async def test_disabled_method_never_settles(payment_context):
    order, collection, methods, _ = payment_context
    methods.find.return_value.to_list.return_value = [{"key": "pix", "active": False, "name": "PIX"}]
    with pytest.raises(HTTPException) as exc:
        await orders.finalize_payment(order, PayIn(payments=[confirmed_pix(20)], emit_invoice=False))
    assert exc.value.status_code == 400
    assert "desativada" in exc.value.detail
    collection.update_one.assert_not_awaited()


@pytest.mark.asyncio
async def test_closed_cash_never_settles(payment_context, monkeypatch):
    order, collection, _, _ = payment_context
    monkeypatch.setattr(orders, "current_cash", AsyncMock(return_value=None))
    with pytest.raises(HTTPException) as exc:
        await orders.finalize_payment(order, PayIn(payments=[Payment(method="dinheiro", amount=20)], emit_invoice=False))
    assert "Caixa fechado" in exc.value.detail
    collection.update_one.assert_not_awaited()


@pytest.mark.asyncio
async def test_already_paid_order_cannot_be_charged_again(payment_context):
    order, collection, _, _ = payment_context
    order["status"] = "pago"
    with pytest.raises(HTTPException) as exc:
        await orders.finalize_payment(order, PayIn(payments=[Payment(method="dinheiro", amount=20)], emit_invoice=False))
    assert exc.value.status_code == 400
    collection.update_one.assert_not_awaited()


@pytest.mark.asyncio
@pytest.mark.parametrize("role", ["garcom", "cozinha", "cliente"])
async def test_only_cashier_and_admin_can_receive(role):
    with pytest.raises(HTTPException) as exc:
        await require("caixa")({"id": "simulated-user", "role": role})
    assert exc.value.status_code == 403


@pytest.mark.asyncio
@pytest.mark.parametrize("role", ["caixa", "admin"])
async def test_cashier_and_admin_can_receive(role):
    user = {"id": "simulated-user", "role": role}
    assert await require("caixa")(user) is user


@pytest.mark.asyncio
async def test_cashier_cannot_access_admin_backup_dependency():
    with pytest.raises(HTTPException) as exc:
        await require()({"role": "caixa"})
    assert exc.value.status_code == 403


@pytest.mark.asyncio
async def test_payment_audit_is_written_with_settlement_and_actor(payment_context):
    order, collection, _, _ = payment_context
    await orders.finalize_payment(order, PayIn(payments=[Payment(method="dinheiro", amount=20)], emit_invoice=False),
                                  actor={"id": "cashier-1", "name": "Cashier", "role": "caixa", "pin_hash": "secret"})
    update = collection.update_one.await_args.args[1]
    assert update["$set"]["status"] == "pago"
    event = update["$push"]["audit_events"]
    assert event["actor_id"] == "cashier-1"
    assert event["values"]["total"] == 20
    assert "secret" not in str(event)


@pytest.mark.asyncio
@pytest.mark.parametrize(("channels", "channel", "allowed"), [
    (None, "qr", True),
    (["caixa"], "caixa", True),
    (["caixa"], "qr", False),
    (["qr"], "delivery", False),
    ([], "comanda", False),
])
async def test_catalog_availability_is_enforced_at_order_entry(monkeypatch, channels, channel, allowed):
    from models.schemas import OrderItemIn

    product = {"id": "test-product", "name": "Produto fictício", "price": 10, "category_id": "test-category"}
    if channels is not None:
        product["channels"] = channels
    database = SimpleNamespace(
        products=SimpleNamespace(find=Mock(return_value=SimpleNamespace(to_list=AsyncMock(return_value=[product])))),
        categories=SimpleNamespace(find=Mock(return_value=SimpleNamespace(to_list=AsyncMock(return_value=[])))),
    )
    monkeypatch.setattr(orders, "db", database)
    monkeypatch.setattr(orders, "ingredient_map", AsyncMock(return_value={}))
    items = [OrderItemIn(product_id=product["id"], qty=1)]
    if allowed:
        result = await orders.build_items(items, channel=channel)
        assert result[0].unit_price == 10
    else:
        with pytest.raises(HTTPException, match="indisponível neste canal"):
            await orders.build_items(items, channel=channel)


def test_manual_pix_requires_explicit_receipt_and_distinct_transaction_references():
    with pytest.raises(HTTPException, match="Confirme o recebimento"):
        orders.validate_payment_details(PayIn(payments=[Payment(method="pix", amount=10)]))
    details = PaymentDetails(reference="TEST-PIX-001")
    payment = Payment(method="pix", amount=10, details=details)
    with pytest.raises(HTTPException, match="Confirme o recebimento"):
        orders.validate_payment_details(PayIn(payments=[payment]))
    details.pix_received = True
    orders.validate_payment_details(PayIn(payments=[payment]))
    second = Payment(method="pix", amount=10, details=PaymentDetails(reference=" test-pix-001 ", pix_received=True))
    with pytest.raises(HTTPException, match="Referência PIX repetida"):
        orders.validate_payment_details(PayIn(payments=[payment, second]))


@pytest.mark.asyncio
async def test_losing_settlement_attempt_cannot_apply_customer_balance(payment_context, monkeypatch):
    order, collection, _, _ = payment_context
    collection.update_one = AsyncMock(return_value=SimpleNamespace(modified_count=0))
    monkeypatch.setattr(orders.db, "fiado_customers", SimpleNamespace(
        find_one=AsyncMock(return_value={"id": "customer", "name": "Cliente fictício", "credit_limit": 0, "balance": 0}),
    ), raising=False)
    adjust = AsyncMock()
    monkeypatch.setattr(orders, "adjust_balance", adjust)
    body = PayIn(payments=[Payment(method="fiado", amount=20)], fiado_customer_id="customer", emit_invoice=False)
    with pytest.raises(HTTPException) as error:
        await orders.finalize_payment(order, body)
    assert error.value.status_code == 409
    assert collection.update_one.await_args.args[0]["status"] == "aberto"
    adjust.assert_not_awaited()


@pytest.mark.asyncio
@pytest.mark.parametrize(("unit", "allowed"), [("kg", True), ("L", True), ("un", False)])
async def test_fractional_sales_validate_unit_and_snapshot_stock_recipe(monkeypatch, unit, allowed):
    from models.schemas import OrderItemIn

    product = {"id": "p", "name": "Teste", "price": 10, "category_id": "category",
               "sale_unit": unit, "stock_ingredient_id": "finished", "recipe": [{"ingredient_id": "raw", "qty": 2}]}
    cursor = lambda records: Mock(return_value=SimpleNamespace(to_list=AsyncMock(return_value=records)))
    monkeypatch.setattr(orders, "db", SimpleNamespace(
        products=SimpleNamespace(find=cursor([product])), categories=SimpleNamespace(find=cursor([])),
    ))
    monkeypatch.setattr(orders, "ingredient_map", AsyncMock(return_value={"finished": {"cost_per_unit": 5}}))
    items = [OrderItemIn(product_id="p", qty=0.375)]
    if allowed:
        result = await orders.build_items(items, channel="caixa")
        assert result[0].qty == 0.375
        assert result[0].sale_unit == unit and result[0].stock_ref
        assert [entry.ingredient_id for entry in result[0].stock_recipe] == ["finished"]
    else:
        with pytest.raises(HTTPException, match="unidades inteiras"):
            await orders.build_items(items, channel="caixa")


@pytest.mark.asyncio
async def test_service_fee_rounds_half_cent_up_before_settlement(payment_context):
    order, _, _, _ = payment_context
    order["items"] = [{"qty": 1, "unit_price": 0.15}]
    result, _ = await orders.finalize_payment(order, PayIn(
        payments=[Payment(method="dinheiro", amount=0.17)], service_pct=10, emit_invoice=False,
    ))
    assert result["service_fee"] == 0.02
    assert result["total"] == 0.17
    assert result["change"] == 0


def test_fractional_subtotal_rounds_once_to_the_nearest_cent():
    assert orders.compute_subtotal({"items": [
        {"qty": 0.125, "unit_price": 0.04},
        {"qty": 0.125, "unit_price": 0.12},
        {"qty": 1, "unit_price": 100, "cancelled": True},
    ]}) == 0.02
    assert orders.compute_subtotal({"items": [{"qty": 0.125, "unit_price": 0.04}]}) == 0.01
