"""Regression checks for FEFO expiry ordering and validated inventory inputs."""
import pytest
from pydantic import ValidationError

from lib.orders import fefo_usable_lots
from models.schemas import InventoryCountIn, LotCountIn, PurchaseIn


def test_fefo_uses_earliest_valid_expiry_and_excludes_expired():
    lots = [
        {"id": "late", "expiry_date": "2026-12-01", "created_at": "2026-11-01"},
        {"id": "expired", "expiry_date": "2026-11-01", "created_at": "2026-10-01"},
        {"id": "soon", "expiry_date": "2026-11-08", "created_at": "2026-11-02"},
        {"id": "undated", "expiry_date": None, "created_at": "2026-10-01"},
    ]
    assert [p["id"] for p in fefo_usable_lots(lots, "2026-11-06")] == ["soon", "late", "undated"]


@pytest.mark.parametrize("value", [-1, float("nan"), float("inf")])
def test_lot_inventory_rejects_invalid_count(value):
    with pytest.raises(ValidationError):
        LotCountIn(purchase_id="lot-1", counted_qty=value)


@pytest.mark.parametrize("value", [-1, float("nan"), float("inf")])
def test_total_inventory_rejects_invalid_count(value):
    with pytest.raises(ValidationError):
        InventoryCountIn(ingredient_id="ing-1", counted_qty=value)


def test_purchase_rejects_invalid_quantities():
    with pytest.raises(ValidationError):
        PurchaseIn(supplier_id="s", ingredient_id="i", qty=0, unit_cost=1)


def test_purchase_accepts_additional_costs_and_bill_due_date():
    purchase = PurchaseIn(supplier_id="s", ingredient_id="i", qty=10, unit_cost=12,
                          freight_cost=8.5, tax_cost=3.5, bill_due_date="2026-12-10")
    assert purchase.freight_cost == 8.5
    assert purchase.tax_cost == 3.5
    assert purchase.bill_due_date == "2026-12-10"
    assert PurchaseIn(supplier_id="s", ingredient_id="i", qty=1, unit_cost=2).freight_cost == 0


@pytest.mark.parametrize("field", ["freight_cost", "tax_cost"])
@pytest.mark.parametrize("value", [-1, float("nan"), float("inf")])
def test_purchase_rejects_invalid_additional_costs(field, value):
    with pytest.raises(ValidationError):
        PurchaseIn(supplier_id="s", ingredient_id="i", qty=1, unit_cost=2, **{field: value})


@pytest.mark.parametrize(("entered", "stock", "qty", "price", "content", "expected"), [
    ("g", "kg", 750, 0.04, None, (0.75, 40, 30)),
    ("kg", "g", 1.25, 16, None, (1250, 0.016, 20)),
    ("ml", "L", 1500, 0.02, None, (1.5, 20, 30)),
    ("L", "ml", 2, 10, None, (2000, 0.01, 20)),
    ("un", "un", 10, 2, None, (10, 2, 20)),
    ("pacote", "un", 5, 6, 4, (20, 1.5, 30)),
    ("caixa", "L", 3, 12, 1.5, (4.5, 8, 36)),
])
def test_purchase_normalizes_quantity_and_price_together(entered, stock, qty, price, content, expected):
    from routers.catalog import purchase_quantity_and_cost

    body = PurchaseIn(supplier_id="s", ingredient_id="i", input_unit=entered, qty=qty,
                      unit_cost=price, package_qty=content)
    assert purchase_quantity_and_cost(body, stock) == pytest.approx(expected)


@pytest.mark.parametrize(("entered", "stock", "qty", "content"), [
    ("g", "L", 500, None),
    ("caixa", "un", 1.5, 2),
    ("pacote", "un", 2, None),
    ("un", "un", 1.1, None),
    ("ml", "L", 0.01, None),
    ("g", "kg", 500, 2),
])
def test_invalid_conversion_is_rejected(entered, stock, qty, content):
    from fastapi import HTTPException
    from routers.catalog import purchase_quantity_and_cost

    body = PurchaseIn(supplier_id="s", ingredient_id="i", input_unit=entered, qty=qty,
                      unit_cost=1, package_qty=content)
    with pytest.raises(HTTPException) as failure:
        purchase_quantity_and_cost(body, stock)
    assert failure.value.status_code == 400
