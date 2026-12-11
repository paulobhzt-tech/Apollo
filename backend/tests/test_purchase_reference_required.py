"""Purchase requests without idempotency identity must fail before database access."""
from types import SimpleNamespace
import pytest
from fastapi import HTTPException
from models.schemas import PurchaseIn
from routers import catalog

@pytest.mark.asyncio
async def test_purchase_without_reference_cannot_change_stock(monkeypatch):
    monkeypatch.setattr(catalog, "db", SimpleNamespace())
    body = PurchaseIn(supplier_id="fictitious", ingredient_id="fictitious", qty=1, unit_cost=1)
    with pytest.raises(HTTPException) as error:
        await catalog.register_purchase(body, {"id": "fictitious"})
    assert error.value.status_code == 422
    assert "referência persistente" in error.value.detail


@pytest.mark.parametrize("unit,capacity,expected_qty,expected_cost", [
    ("L", 50, 100, 10),
    ("ml", 50000, 100000, 0.01),
])
def test_barrel_purchase_volume_and_cost(unit, capacity, expected_qty, expected_cost):
    body = PurchaseIn(supplier_id="fictitious", ingredient_id="fictitious",
                      qty=2, unit_cost=500, input_unit="barril", package_qty=capacity)
    qty, cost, subtotal = catalog.purchase_quantity_and_cost(body, unit)
    assert qty == expected_qty
    assert cost == pytest.approx(expected_cost)
    assert subtotal == 1000
    assert qty * cost == pytest.approx(subtotal)


@pytest.mark.parametrize("unit,qty,capacity", [
    ("kg", 1, 50), ("g", 1, 50), ("un", 1, 50),
    ("L", 1.5, 50), ("L", 1, None), ("L", 1, 0.00001),
])
def test_barrel_rejects_incompatible_or_invalid_conversion(unit, qty, capacity):
    body = PurchaseIn(supplier_id="fictitious", ingredient_id="fictitious",
                      qty=qty, unit_cost=500, input_unit="barril", package_qty=capacity)
    with pytest.raises(HTTPException) as error:
        catalog.purchase_quantity_and_cost(body, unit)
    assert error.value.status_code == 400
