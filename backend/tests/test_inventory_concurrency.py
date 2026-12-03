"""Stock adjustments must not overwrite a concurrent inventory change."""
from types import SimpleNamespace
from unittest.mock import AsyncMock
import pytest
from fastapi import HTTPException
from routers import catalog


@pytest.mark.asyncio
async def test_inventory_count_detects_concurrent_stock_change(monkeypatch):
    ing = {"id": "i-1", "name": "Carne", "stock": 10.0}
    ingredients = SimpleNamespace(
        find_one=AsyncMock(return_value=ing),
        update_one=AsyncMock(return_value=SimpleNamespace(matched_count=0)),
    )
    fake_db = SimpleNamespace(ingredients=ingredients, inventory_counts=SimpleNamespace(insert_one=AsyncMock()))
    monkeypatch.setattr(catalog, "db", fake_db)
    body = SimpleNamespace(ingredient_id="i-1", counted_qty=8.0, note="Conferencia",
                           model_dump=lambda **kwargs: {"ingredient_id": "i-1", "counted_qty": 8.0, "note": "Conferencia"})
    with pytest.raises(HTTPException) as error:
        await catalog.apply_inventory_count(body, {"name": "Operador"})
    assert error.value.status_code == 409
    assert ingredients.update_one.await_args.args[0] == {"id": "i-1", "stock": 10.0}
    fake_db.inventory_counts.insert_one.assert_not_awaited()


@pytest.mark.asyncio
async def test_stock_outflow_requires_available_quantity_unless_explicitly_allowed(monkeypatch):
    ing = {"id": "i-1", "name": "Carne", "stock": 3.0}
    ingredients = SimpleNamespace(
        find_one=AsyncMock(return_value=ing),
        update_one=AsyncMock(return_value=SimpleNamespace(matched_count=0)),
    )
    fake_db = SimpleNamespace(ingredients=ingredients, stock_moves=SimpleNamespace(insert_one=AsyncMock()))
    monkeypatch.setattr(catalog, "db", fake_db)
    body = SimpleNamespace(ingredient_id="i-1", type="saida", qty=5.0, note="", reason="")
    with pytest.raises(HTTPException) as error:
        await catalog.create_move(body, {"name": "Operador"})
    assert error.value.status_code == 409
    assert ingredients.update_one.await_args.args[0]["$or"] == [
        {"stock": {"$gte": 5.0}}, {"block_negative_stock": False},
    ]
    fake_db.stock_moves.insert_one.assert_not_awaited()


@pytest.mark.asyncio
async def test_purchase_includes_freight_and_taxes_in_weighted_average(monkeypatch):
    from models.schemas import PurchaseIn

    ingredients = SimpleNamespace(
        find_one=AsyncMock(return_value={"id": "i-1", "name": "Carne", "unit": "kg"}),
        update_one=AsyncMock(return_value=SimpleNamespace(matched_count=1)),
    )
    purchases = SimpleNamespace(insert_one=AsyncMock())
    moves = SimpleNamespace(insert_one=AsyncMock())
    monkeypatch.setattr(catalog, "db", SimpleNamespace(
        suppliers=SimpleNamespace(find_one=AsyncMock(return_value={"name": "Fornecedor"})),
        ingredients=ingredients, purchases=purchases, stock_moves=moves,
    ))
    body = PurchaseIn(supplier_id="s-1", ingredient_id="i-1", qty=10, unit_cost=12,
                      freight_cost=8.5, tax_cost=3.5, bill_due_date="2026-12-10")
    result = await catalog.apply_purchase(body, {"name": "Operador"})
    assert result["total_cost"] == 132.0
    assert result["bill_due_date"] == "2026-12-10"
    assert result["freight_cost"] == 8.5
    assert result["tax_cost"] == 3.5
    update = ingredients.update_one.await_args.args[1][0]["$set"]
    assert update["cost_per_unit"]["$round"][0]["$divide"][0]["$add"][1] == 132.0
    assert update["stock"]["$add"][1] == 10
    assert purchases.insert_one.await_count == 1
    assert moves.insert_one.await_count == 1


@pytest.mark.asyncio
async def test_purchase_rejects_invalid_bill_date_before_stock_change(monkeypatch):
    from models.schemas import PurchaseIn

    ingredients = SimpleNamespace(
        find_one=AsyncMock(return_value={"id": "i-1", "name": "Carne", "unit": "kg"}),
        update_one=AsyncMock(),
    )
    monkeypatch.setattr(catalog, "db", SimpleNamespace(
        suppliers=SimpleNamespace(find_one=AsyncMock(return_value={"name": "Fornecedor"})),
        ingredients=ingredients,
    ))
    body = PurchaseIn(supplier_id="s-1", ingredient_id="i-1", qty=10, unit_cost=12,
                      bill_due_date="2026-12-99")
    with pytest.raises(HTTPException) as error:
        await catalog.apply_purchase(body, {"name": "Operador"})
    assert error.value.status_code == 400
    ingredients.update_one.assert_not_awaited()


@pytest.mark.asyncio
@pytest.mark.parametrize("operation", ["inventory", "lot", "move"])
async def test_stock_counts_and_moves_reject_fractional_pieces(monkeypatch, operation):
    from models.schemas import InventoryCountIn, LotCountIn, StockMoveIn

    ingredients = SimpleNamespace(
        find_one=AsyncMock(return_value={"id": "i-1", "name": "Embalagem", "unit": "un"}),
        update_one=AsyncMock(),
    )
    purchases = SimpleNamespace(
        find_one=AsyncMock(return_value={"id": "p-1", "ingredient_id": "i-1", "remaining_qty": 10}),
        update_one=AsyncMock(),
    )
    monkeypatch.setattr(catalog, "db", SimpleNamespace(ingredients=ingredients, purchases=purchases))
    actor = {"name": "Operador"}
    with pytest.raises(HTTPException) as error:
        if operation == "inventory":
            await catalog.apply_inventory_count(InventoryCountIn(ingredient_id="i-1", counted_qty=2.5), actor)
        elif operation == "lot":
            await catalog.apply_lot_count(LotCountIn(purchase_id="p-1", counted_qty=2.5), actor)
        else:
            await catalog.create_move(StockMoveIn(ingredient_id="i-1", type="entrada", qty=2.5), actor)

    assert error.value.status_code == 400
    ingredients.update_one.assert_not_awaited()
    purchases.update_one.assert_not_awaited()


@pytest.mark.asyncio
@pytest.mark.parametrize(("operation", "quantity"), [
    ("entrada", 0.00001), ("saida", 0.00001), ("perda", 0.00001), ("ajuste", -0.00001),
])
async def test_stock_move_rejects_quantities_that_cannot_be_recorded(monkeypatch, operation, quantity):
    from models.schemas import StockMoveIn

    ingredients = SimpleNamespace(
        find_one=AsyncMock(return_value={"id": "i-1", "name": "Carne", "unit": "kg", "stock": 2}),
        update_one=AsyncMock(),
    )
    moves = SimpleNamespace(insert_one=AsyncMock())
    monkeypatch.setattr(catalog, "db", SimpleNamespace(ingredients=ingredients, stock_moves=moves))
    body = StockMoveIn(ingredient_id="i-1", type=operation, qty=quantity, reason="desperdicio")
    with pytest.raises(HTTPException) as error:
        await catalog.apply_stock_move(body, {"name": "Operador"})

    assert error.value.status_code == 400
    ingredients.update_one.assert_not_awaited()
    moves.insert_one.assert_not_awaited()


@pytest.mark.asyncio
async def test_stock_loss_checks_and_records_the_same_rounded_quantity(monkeypatch):
    from models.schemas import StockMoveIn

    ingredients = SimpleNamespace(
        find_one=AsyncMock(return_value={"id": "i-1", "name": "Carne", "unit": "kg", "stock": 1.0001,
                                         "cost_per_unit": 100}),
        update_one=AsyncMock(return_value=SimpleNamespace(matched_count=1)),
    )
    moves = SimpleNamespace(insert_one=AsyncMock())
    monkeypatch.setattr(catalog, "db", SimpleNamespace(ingredients=ingredients, stock_moves=moves))
    body = StockMoveIn(ingredient_id="i-1", type="perda", qty=1.00014, reason="desperdicio")
    await catalog.apply_stock_move(body, {"name": "Operador"})

    query, update = ingredients.update_one.await_args.args
    assert query == {"id": "i-1", "stock": {"$gte": 1.0001}}
    assert update["$inc"] == {"stock": -1.0001}
    ledger = moves.insert_one.await_args.args[0]
    assert ledger["qty"] == -1.0001
    assert ledger["cost_total"] == 100.01


@pytest.mark.asyncio
async def test_absolute_stock_adjustment_corrects_legacy_precision(monkeypatch):
    from models.schemas import StockMoveIn

    ingredients = SimpleNamespace(
        find_one=AsyncMock(return_value={"id": "i-1", "name": "Carne", "unit": "kg", "stock": 1.00003}),
        update_one=AsyncMock(return_value=SimpleNamespace(matched_count=1)),
    )
    moves = SimpleNamespace(insert_one=AsyncMock())
    monkeypatch.setattr(catalog, "db", SimpleNamespace(ingredients=ingredients, stock_moves=moves))
    body = StockMoveIn(ingredient_id="i-1", type="ajuste", qty=0)
    await catalog.apply_stock_move(body, {"name": "Operador"})

    query, update = ingredients.update_one.await_args.args
    assert query["stock"] == 1.00003
    assert update["$set"]["stock"] == 0
    assert moves.insert_one.await_args.args[0]["qty"] == -1


@pytest.mark.asyncio
@pytest.mark.parametrize("case", [{"kg": 5e-324}, {"purchase_cost": 1e308, "extra_cost": 1e308}])
async def test_production_batch_rejects_nonfinite_calculations_without_writing(monkeypatch, case):
    from models.schemas import ProductionBatchIn

    monkeypatch.setattr(catalog, "db", SimpleNamespace())
    body = ProductionBatchIn(**{"ingredient_id": "carne", "kg": 10, "units": 50, "purchase_cost": 120, **case})
    with pytest.raises(HTTPException) as error:
        await catalog.apply_production_batch(body, {"name": "Operador"})
    assert error.value.status_code == 400


@pytest.mark.asyncio
@pytest.mark.parametrize(("counted", "expected_delta"), [(6.75, -3.25), (10.0, 0.0), (12.5, 2.5)])
async def test_lot_count_audits_stock_delta_in_same_session(monkeypatch, counted, expected_delta):
    from models.schemas import LotCountIn

    purchases = SimpleNamespace(
        find_one=AsyncMock(return_value={"id": "p-1", "ingredient_id": "i-1", "remaining_qty": 10.0}),
        update_one=AsyncMock(return_value=SimpleNamespace(matched_count=1)),
    )
    ingredients = SimpleNamespace(
        find_one=AsyncMock(return_value={"id": "i-1", "unit": "kg", "name": "Carne"}),
        update_one=AsyncMock(return_value=SimpleNamespace(matched_count=1)),
    )
    counts = SimpleNamespace(insert_one=AsyncMock())
    moves = SimpleNamespace(insert_one=AsyncMock())
    monkeypatch.setattr(catalog, "db", SimpleNamespace(
        ingredients=ingredients, purchases=purchases, inventory_counts=counts, stock_moves=moves,
    ))
    session = object()
    result = await catalog.apply_lot_count(LotCountIn(purchase_id="p-1", counted_qty=counted, note="Conferência física"),
                                          {"name": "Operador"}, session=session)

    assert result["difference"] == expected_delta
    assert ingredients.update_one.await_args.args[1]["$inc"] == {"stock": expected_delta}
    count = counts.insert_one.await_args.args[0]
    assert count["difference"] == expected_delta
    assert count["purchase_id"] == "p-1"
    assert counts.insert_one.await_args.kwargs["session"] is session
    if expected_delta:
        movement = moves.insert_one.await_args.args[0]
        assert movement["ingredient_name"] == "Carne"
        assert movement["type"] == "ajuste"
        assert movement["qty"] == expected_delta
        assert movement["stock_ref"] == f"lot-count:{count['id']}"
        assert moves.insert_one.await_args.kwargs["session"] is session
    else:
        moves.insert_one.assert_not_awaited()
