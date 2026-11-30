"""Catalog and purchase replay using a disposable standalone MongoDB."""
from types import SimpleNamespace
from unittest.mock import AsyncMock
from uuid import uuid4

import pytest
from fastapi import HTTPException
from pydantic import ValidationError

from lib.db import db
from models.schemas import CategoryIn, IngredientIn, ProductIn, PurchaseIn, SupplierIn
from routers import catalog

@pytest.mark.parametrize("schema, fields", [
    (CategoryIn, {}),
    (IngredientIn, {"unit": "kg"}),
    (SupplierIn, {}),
])
def test_catalog_normalizes_names_and_rejects_whitespace_only(schema, fields):
    assert schema(name="  Cadastro  ", **fields).name == "Cadastro"
    with pytest.raises(ValidationError):
        schema(name="   ", **fields)


@pytest.mark.asyncio(loop_scope="session")
async def test_catalog_purchase_recovers_replay_without_duplicating_stock(monkeypatch):
    if not db.name.startswith("apollo_restore_test_"):
        pytest.skip("Requer um MongoDB descartável")
    # Select the standalone purchase protocol while using the disposable
    # collection fixtures. Replica-set purchases have their own integration test.
    monkeypatch.setattr(db, "command", AsyncMock(return_value={}))
    prefix = f"catalog-test-{uuid4().hex}"
    user = {"id": prefix, "name": "Operador fictício"}
    station = prefix
    await db.environments.insert_one({"key": station})
    supplier = await catalog.create_supplier(SupplierIn(name=f"{prefix} fornecedor"), user)
    ingredient = await catalog.create_ingredient(IngredientIn(name=f"{prefix} insumo", unit="un"), user)
    category = await catalog.create_category(CategoryIn(name=f"{prefix} categoria", station=station), user)
    product = await catalog.create_product(ProductIn(name=f"{prefix} produto", category_id=category["id"],
        price=10, sale_unit="un", stock_ingredient_id=ingredient["id"]), user)
    body = PurchaseIn(supplier_id=supplier["id"], ingredient_id=ingredient["id"],
        product_id=product["id"], qty=2, unit_cost=5, client_ref=f"{prefix}-first")
    try:
        bad = body.model_copy(update={"qty": 1.5})
        with pytest.raises(HTTPException, match="quantidades inteiras"):
            await catalog.register_purchase(bad, user)
        result = await catalog.register_purchase(body, user)
        assert result["total_cost"] == 10
        assert (await catalog.register_purchase(body, user))["id"] == result["id"]
        with pytest.raises(HTTPException, match="outros dados"):
            await catalog.register_purchase(body.model_copy(update={"qty": 3}), user)
        assert (await db.ingredients.find_one({"id": ingredient["id"]}))["stock"] == 2

        interrupted = body.model_copy(update={"client_ref": f"{prefix}-second"})
        broken_db = SimpleNamespace(
            command=db.command, suppliers=db.suppliers, ingredients=db.ingredients, products=db.products,
            purchases=db.purchases, purchase_attempts=db.purchase_attempts,
            stock_moves=SimpleNamespace(insert_one=AsyncMock(side_effect=RuntimeError("interrupção fictícia"))),
        )
        with monkeypatch.context() as patch:
            patch.setattr(catalog, "db", broken_db)
            with pytest.raises(RuntimeError, match="interrupção fictícia"):
                await catalog.register_purchase(interrupted, user)
        with pytest.raises(HTTPException, match="sem confirmação"):
            await catalog.register_purchase(interrupted, user)
        assert (await db.ingredients.find_one({"id": ingredient["id"]}))["stock"] == 4
        assert await db.stock_moves.count_documents({"ingredient_id": ingredient["id"]}) == 1
    finally:
        purchases = await db.purchases.find({"ingredient_id": ingredient["id"]}, {"_id": 1}).to_list(20)
        await db.purchase_attempts.delete_many({"_id": {"$in": [row["_id"] for row in purchases]}})
        await db.purchases.delete_many({"ingredient_id": ingredient["id"]})
        await db.stock_moves.delete_many({"ingredient_id": ingredient["id"]})
        await db.products.delete_one({"id": product["id"]})
        await db.ingredients.delete_one({"id": ingredient["id"]})
        await db.categories.delete_one({"id": category["id"]})
        await db.suppliers.delete_one({"id": supplier["id"]})
        await db.environments.delete_one({"key": station})


@pytest.mark.asyncio(loop_scope="session")
async def test_legacy_product_updates_validate_the_effective_stock_link():
    if not db.name.startswith("apollo_restore_test_"):
        pytest.skip("Requer um MongoDB descartável")
    suffix = uuid4().hex
    category = await catalog.create_category(CategoryIn(name=f"Categoria {suffix}", station=""), {})
    ingredient = await catalog.create_ingredient(IngredientIn(name=f"Carne {suffix}", unit="kg"), {})
    product_fields = {"name": f"Produto {suffix}", "category_id": category["id"], "price": 10}
    product = await catalog.create_product(ProductIn(**product_fields, sale_unit="kg"), {})
    try:
        linked = await catalog.update_product(
            product["id"], ProductIn(**product_fields, stock_ingredient_id=ingredient["id"]), {},
        )
        assert linked["sale_unit"] == "kg"
        assert linked["stock_ingredient_id"] == ingredient["id"]
        with pytest.raises(HTTPException, match="mesma unidade"):
            await catalog.update_product(product["id"], ProductIn(**product_fields, sale_unit="un"), {})

        renamed = await catalog.update_product(product["id"], ProductIn(**{**product_fields, "name": "Carne"}), {})
        assert renamed["sale_unit"] == "kg"
        assert renamed["stock_ingredient_id"] == ingredient["id"]
        changed_unit = await catalog.update_product(
            product["id"], ProductIn(**product_fields, sale_unit="un", stock_ingredient_id=None), {},
        )
        assert changed_unit["sale_unit"] == "un"
        assert changed_unit["stock_ingredient_id"] is None
    finally:
        await db.products.delete_one({"id": product["id"]})
        await db.ingredients.delete_one({"id": ingredient["id"]})
        await db.categories.delete_one({"id": category["id"]})


@pytest.mark.asyncio(loop_scope="session")
async def test_recipe_validates_units_without_invalidating_legacy_products():
    if not db.name.startswith("apollo_restore_test_"):
        pytest.skip("Requer um MongoDB descartável")
    suffix = uuid4().hex
    category = await catalog.create_category(CategoryIn(name=f"Categoria {suffix}", station=""), {})
    whole = await catalog.create_ingredient(IngredientIn(name=f"Insumo {suffix}", unit="un"), {})
    weight = await catalog.create_ingredient(IngredientIn(name=f"Carne {suffix}", unit="kg"), {})
    fields = {"name": f"Produto {suffix}", "category_id": category["id"], "price": 10}
    fractional_whole = {"ingredient_id": whole["id"], "qty": 0.5}
    fractional_weight = {"ingredient_id": weight["id"], "qty": 0.125}
    try:
        with pytest.raises(HTTPException, match="quantidade inteira"):
            await catalog.create_product(ProductIn(**fields, recipe=[fractional_whole]), {})
        with pytest.raises(HTTPException, match="Insumo inválido"):
            await catalog.create_product(
                ProductIn(**fields, recipe=[{"ingredient_id": f"missing-{suffix}", "qty": 1}]), {},
            )
        product = await catalog.create_product(ProductIn(**fields, recipe=[fractional_weight]), {})
        await db.products.update_one({"id": product["id"]}, {"$set": {"recipe": [fractional_whole]}})
        updated = await catalog.update_product(
            product["id"], ProductIn(**fields, recipe=[fractional_whole, fractional_weight]), {},
        )
        assert updated["recipe"] == [fractional_whole, fractional_weight]
        with pytest.raises(HTTPException, match="quantidade inteira"):
            await catalog.update_product(
                product["id"], ProductIn(**fields, recipe=[{**fractional_whole, "qty": 0.25}]), {},
            )
    finally:
        await db.products.delete_many(fields)
        await db.ingredients.delete_many({"id": {"$in": [whole["id"], weight["id"]]}})
        await db.categories.delete_one({"id": category["id"]})


@pytest.mark.asyncio(loop_scope="session")
async def test_product_barcode_is_preserved_on_legacy_update_and_can_be_cleared():
    if not db.name.startswith("apollo_restore_test_"):
        pytest.skip("Requer um MongoDB descartável")
    category = await catalog.create_category(CategoryIn(name=f"Barras {uuid4().hex}", station=""), {})
    fields = {"name": "Produto fictício", "category_id": category["id"], "price": 10, "code": "PLU01"}
    product = None
    try:
        product = await catalog.create_product(ProductIn(**fields, barcode=" 001234567890 "), {})
        assert product["barcode"] == "001234567890"
        assert product["code"] == "PLU01"
        renamed = await catalog.update_product(product["id"], ProductIn(**{**fields, "name": "Renomeado"}), {})
        assert renamed["barcode"] == "001234567890"
        cleared = await catalog.update_product(product["id"], ProductIn(**fields, barcode=""), {})
        assert cleared["barcode"] == ""
    finally:
        if product is not None:
            await db.products.delete_one({"id": product["id"]})
        await db.categories.delete_one({"id": category["id"]})
