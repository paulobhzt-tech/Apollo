import asyncio
import json
import os
import re

uri = os.environ.get("MONGO_URL", "")
database = os.environ.get("DB_NAME", "")
if (os.environ.get("APOLLO_DISPOSABLE_TESTS") != "1"
        or not re.fullmatch(r"mongodb://127[.]0[.]0[.]1:[0-9]+/\?replicaSet=[a-zA-Z0-9_]+&directConnection=true", uri)
        or not re.fullmatch(r"apollo_partial_ci_p6423_example_[a-z0-9]{1,12}", database)
        or os.environ.get("APOLLO_CASH_MODE") != "shared"):
    raise SystemExit("Use uma réplica descartável em loopback, caixa compartilhado e banco novo de teste.")

from fastapi import HTTPException
from lib.db import db, ensure_indexes
from lib.orders import method_totals
from models.schemas import CancelIn, CashCloseIn, CashSession, OpenTableIn, Order, OrderItem, PayIn, Payment, PaymentDetails, Table
from routers.operations import cancel_order, cash_close
from routers.tables import PartialBillIn, PartialPaymentIn, pay_partial_bill, preview_partial_bill, open_table

async def main():
    assert db.name.startswith("apollo_partial_ci_p6423_example")
    assert not await db.list_collection_names()
    await ensure_indexes()
    guests = ["Cliente A", "Cliente B", "Cliente C"]
    actor = {"id": "lab-caixa-p6422", "name": "Caixa fictício", "role": "caixa"}
    table = Table(id="lab-mesa", number=900, status="ocupada", order_id="lab-pedido",
                  total=150, customers=guests).model_dump()
    order = Order(id="lab-pedido", number=900, channel="mesa", source="mesa", table_id=table["id"],
                  items=[OrderItem(id=f"i-{i}", product_id=f"p-{i}", name=f"Item {i + 1}", qty=1,
                                   unit_price=50, customer_name=guest) for i, guest in enumerate(guests)],
                  subtotal=150, total=150).model_dump()
    await db.tables.insert_one(table)
    await db.orders.insert_one(order)
    await db.cash_sessions.insert_one(CashSession(id="lab-caixa", opened_by_name=actor["name"], opening_amount=100).model_dump())
    payments = [Payment(method="pix", amount=50, details=PaymentDetails(reference="pix-ficticio", pix_received=True)),
                Payment(method="credito", amount=50, brand="visa"), Payment(method="dinheiro", amount=50)]
    receipts = []
    balances = []
    for i, payment in enumerate(payments):
        quantities = {f"i-{i}": 1}
        quote = await preview_partial_bill(table["id"], PartialBillIn(quantities=quantities), actor)
        payload = PartialPaymentIn(quantities=quantities, customer_name=guests[i],
                                   payment=PayIn(payments=[payment], emit_invoice=False),
                                   expected_order_id=quote["order_id"], expected_revision=quote["revision"],
                                   expected_subtotal=quote["subtotal"], expected_remaining_subtotal=quote["remaining_subtotal"],
                                   client_ref=f"p6422-recebimento-{i}")
        receipt = (await pay_partial_bill(table["id"], payload, actor))["order"]
        assert (await pay_partial_bill(table["id"], payload, actor))["order"]["id"] == receipt["id"]
        assert receipt["total"] == 50 and receipt["cash_session_id"] == "lab-caixa"
        receipts.append(receipt)
        parent = await db.orders.find_one({"id": order["id"]})
        balances.append(parent["total"])
    assert balances == [100, 50, 0]
    assert await db.orders.count_documents({"parent_order_id": order["id"]}) == 3
    totals = method_totals(receipts)
    assert totals == {"pix": 50, "credito": 50, "dinheiro": 50}
    assert parent["closed_by_partial_payments"]
    assert (await db.tables.find_one({"id": table["id"]}))["status"] == "livre"
    refund = os.environ.get("APOLLO_TEST_REFUND") == "1"
    if refund:
        waiter = {"id": "lab-garcom-p6423", "name": "Garçom fictício", "role": "garcom"}
        reopened = await open_table(table["id"], OpenTableIn(people=1), waiter)
        reason = CancelIn(reason="Estorno fictício de recibo independente")
        try:
            await cancel_order(receipts[-1]["id"], reason, actor)
        except HTTPException as denied:
            assert denied.status_code == 403
        else:
            raise AssertionError("Estorno sem permissão")
        admin = {"id": "lab-gerente-p6423", "name": "Gerente fictício", "role": "admin"}
        refunded = await cancel_order(receipts[-1]["id"], reason, admin)
        assert refunded["status"] == "cancelado"
        assert refunded["audit_events"][-1]["actor_id"] == admin["id"]
        assert (await db.tables.find_one({"id": table["id"]}))["order_id"] == reopened["order_id"]
    counted = 100 if refund else 150
    closing = await cash_close(CashCloseIn(counted_amount=counted, expected_session_id="lab-caixa"), actor)
    assert closing["status"] == "fechado" and closing["difference"] == 0
    assert closing["sales_count"] == (2 if refund else 3) and closing["sales_total"] == (100 if refund else 150)
    print(json.dumps({"modo": "por itens vinculados a clientes", "totais_por_metodo_antes_de_estorno": totals,
                      "diferenca_caixa_centavos": round(closing["difference"] * 100), "saldos": balances,
                      "recebimentos": len(receipts), "reenvios": 3, "fechamento_por_baixas": True,
                      "estorno_individual_auditado_sem_afetar_nova_comanda": refund}, ensure_ascii=False))


asyncio.run(main())
