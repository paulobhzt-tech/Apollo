"""Transactional settlement of an immutable division of a table order."""
from typing import Annotated, Literal
from uuid import uuid4

from fastapi import APIRouter, Depends, HTTPException, Request, Response
from pydantic import BaseModel, Field

from lib.audit import audit_event
from lib.auth import cancel_authorizer, require
from lib.bill_allocation import allocate_cents, money_cents
from lib.cash_register_gate import cash_register_gate
from lib.cash_scope import cash_scope, claim_cash
from lib.db import db
from lib.operation_receipts import operation_device, run_operation
from lib.orders import (card_payment_audit, current_cash, free_table, method_totals, next_seq,
                        now, validate_methods, validate_payment_details)
from models.schemas import Order, PayIn, Refund
from routers.operations import record_refund_adjustment
from routers.tables import get_table, has_pending_table_tickets, partial_bill_revision, partial_settlement_closure

router = APIRouter()
Cents = Annotated[int, Field(strict=True, gt=0, le=100_000_000)]


class Participant(BaseModel):
    name: str = Field(min_length=1, max_length=80)
    value: int = Field(default=0, strict=True, ge=0, le=100_000_000)


class CreateDivision(BaseModel):
    mode: Literal["equal", "percentage", "amount"]
    participants: list[Participant] = Field(min_length=2, max_length=50)
    expected_revision: str = Field(pattern=r"^[a-f0-9]{64}$")
    expected_total_cents: Cents


class SharePayment(BaseModel):
    amount_cents: Cents
    share_revision: int = Field(strict=True, ge=0)
    expected_cash_session_id: str = Field(min_length=1, max_length=128)
    payment: PayIn


class ShareRefund(BaseModel):
    amount_cents: Cents
    share_revision: int = Field(strict=True, ge=0)
    method: str = Field(min_length=1, max_length=80)
    reason: str = Field(min_length=3, max_length=300)
    manager_pin: str | None = None


def require_reference(request: Request):
    if not request.headers.get("Idempotency-Key"):
        raise HTTPException(428, "Envie a chave de idempotência da operação.")


async def division_order(order_id, **options):
    order = await db.orders.find_one({"id": order_id, "bill_division": {"$exists": True}}, {"_id": 0}, **options)
    if not order:
        raise HTTPException(404, "Divisão ainda não confirmada.")
    return order


def share_at(division, share_id, expected_revision):
    share = next((row for row in division["shares"] if row["id"] == share_id), None)
    if not share:
        raise HTTPException(404, "Cota não encontrada.")
    if share["revision"] != expected_revision:
        raise HTTPException(409, "A cota mudou. Atualize e confira o saldo.")
    return share


def division_balance(division):
    return sum(share["amount_cents"] - share["confirmed_cents"] for share in division["shares"])


async def update_division(order, division, user, event, session):
    balance = division_balance(division)
    division["balance_cents"] = balance
    previous_version = division["version"]
    division["version"] += 1
    table = await db.tables.find_one({"id": division["table_id"], "order_id": order["id"]}, session=session)
    closure = None
    if table and balance == 0 and not await has_pending_table_tickets(order["id"], session=session):
        closure = partial_settlement_closure(user)
    values = {"bill_division": division, "bill_balance_cents": balance}
    events = [event]
    if closure:
        values.update(closure["$set"])
        events.append(closure["$push"]["audit_events"])
        division["released"] = True
    result = await db.orders.update_one(
        {"id": order["id"], "bill_division.version": previous_version},
        {"$set": values, "$push": {"audit_events": {"$each": events}}}, session=session)
    if result.modified_count != 1:
        raise HTTPException(409, "Divisão alterada. Confira antes de continuar.")
    if closure:
        await free_table(table["id"], expected_order_id=order["id"], session=session)
    elif table:
        await db.tables.update_one({"id": table["id"], "order_id": order["id"]},
                                  {"$set": {"total": balance / 100}}, session=session)


@router.get("/orders/{order_id}/bill-division")
async def get_division(order_id: str, response: Response, _: dict = Depends(require("caixa"))):
    response.headers["Cache-Control"] = "no-store"
    return (await division_order(order_id))["bill_division"]


@router.post("/tables/{table_id}/bill-division")
async def create_division(table_id: str, body: CreateDivision, request: Request,
                          user: dict = Depends(require("caixa"))):
    require_reference(request)

    async def apply(session):
        table = await get_table(table_id, session=session)
        order = await db.orders.find_one({"id": table.get("order_id"), "status": "aberto"}, {"_id": 0}, session=session)
        if not order or partial_bill_revision(order, table) != body.expected_revision:
            raise HTTPException(409, "A comanda mudou. Calcule a divisão novamente.")
        if any(not batch.get("complete") for batch in order.get("table_item_batches", {}).values()):
            raise HTTPException(409, "Ainda há envio de itens em andamento.")
        if await db.orders.find_one({"parent_order_id": order["id"]}, {"_id": 1}, session=session):
            raise HTTPException(409, "Use a quitação por itens para continuar esta comanda.")
        names = [person.name.strip() for person in body.participants]
        if not all(names) or len({name.casefold() for name in names}) != len(names):
            raise HTTPException(400, "Informe nomes distintos para os participantes.")
        items = [item for item in order["items"] if not item.get("cancelled")]
        total = money_cents(round(sum(item["qty"] * item["unit_price"] for item in items), 2))
        if total != body.expected_total_cents:
            raise HTTPException(409, "O total mudou. Confirme a prévia da comanda inteira.")
        try:
            amounts = allocate_cents(total, body.mode, [person.value for person in body.participants])
        except ValueError as error:
            raise HTTPException(400, str(error)) from error
        division = {"id": uuid4().hex, "order_id": order["id"], "table_id": table_id, "mode": body.mode,
                    "version": 1, "total_cents": total, "balance_cents": total, "released": False,
                    "cost_cents": money_cents(round(sum(i["qty"] * i.get("unit_cost", 0) for i in items), 2)),
                    "shares": [{"id": uuid4().hex, "name": name, "amount_cents": amount, "confirmed_cents": 0,
                                "refunded_cents": 0, "revision": 0, "payments": []}
                               for name, amount in zip(names, amounts)]}
        result = await db.orders.update_one({"id": order["id"], "status": "aberto", "items": order["items"]},
            {"$set": {"status": "em_quitacao", "bill_division": division, "bill_balance_cents": total},
             "$push": {"audit_events": audit_event("bill_division_created", user,
                                                   correlation=division["id"], values={"cents": total})}}, session=session)
        if not result.modified_count:
            raise HTTPException(409, "A comanda mudou. Calcule a divisão novamente.")
        bound = await db.tables.update_one({"id": table_id, "order_id": order["id"],
            "customers": table.get("customers")}, {"$set": {"bill_division_id": division["id"]}}, session=session)
        if not bound.modified_count:
            raise HTTPException(409, "A mesa mudou. Confira os participantes novamente.")
        return division

    return await run_operation(request, user, "bill_division_create", table_id, body, apply)


@router.post("/orders/{order_id}/bill-division/{share_id}/pay")
async def pay_share(order_id: str, share_id: str, body: SharePayment, request: Request,
                    user: dict = Depends(require("caixa"))):
    require_reference(request)

    async def apply(session):
        order = await division_order(order_id, session=session)
        division = order["bill_division"]
        share = share_at(division, share_id, body.share_revision)
        pay = body.payment
        validate_payment_details(pay)
        if pay.discount or pay.service_pct or pay.emit_invoice or any(p.method == "fiado" for p in pay.payments):
            raise HTTPException(400, "Use pagamento não fiscal sem desconto, serviço ou fiado nesta cota.")
        if any(p.method in ("credito", "debito") and not p.brand for p in pay.payments):
            raise HTTPException(400, "Informe a bandeira do cartão.")
        if any(p.method == "pix" and p.details is None for p in pay.payments):
            raise HTTPException(400, "Confirme o PIX manual e informe a referência.")
        if len(pay.payments) > 20:
            raise HTTPException(400, "Use até 20 lançamentos em cada recebimento.")
        await validate_methods([p.method for p in pay.payments])
        if body.amount_cents > share["amount_cents"] - share["confirmed_cents"]:
            raise HTTPException(409, "O valor ultrapassa o saldo da cota.")
        received = sum(money_cents(p.amount) for p in pay.payments)
        change = received - body.amount_cents
        cash_received = sum(money_cents(p.amount) for p in pay.payments if p.method == "dinheiro")
        if change < 0 or change > cash_received:
            raise HTTPException(400, "Valor insuficiente ou troco superior ao dinheiro recebido.")
        cash = await current_cash(**cash_scope(user), session=session)
        if not cash:
            raise HTTPException(400, "Abra o caixa para receber a cota.")
        if cash["id"] != body.expected_cash_session_id:
            raise HTTPException(409, "O turno mudou. Confira o caixa antes de receber.")
        await claim_cash(cash, session=session)
        number = await next_seq("order", session=session)
        receipts = [entry for row in division["shares"] for entry in row["payments"]]
        cost = division["cost_cents"] * body.amount_cents // division["total_cents"]
        if body.amount_cents == division_balance(division):
            cost = division["cost_cents"] - sum(entry["net_cost_cents"] for entry in receipts)
        reference = request.headers["Idempotency-Key"]
        event = audit_event("bill_share_paid", user, correlation=reference,
                            values={"cents": body.amount_cents, "change_cents": change, **card_payment_audit(pay)})
        receipt = Order(number=number, channel="mesa", source=order["source"],
            table_number=order.get("table_number"), table_label=order.get("table_label", ""),
            customer={"name": share["name"]}, status="pago", total=body.amount_cents / 100, subtotal=body.amount_cents / 100,
            payments=pay.payments, change=change / 100, cmv=cost / 100, paid_at=now(),
            waiter_id=order.get("waiter_id"), waiter_name=order.get("waiter_name", ""),
            cash_session_id=cash["id"], audit_events=[event], bill_share_id=share_id, parent_order_id=order_id).model_dump()
        receipt["bill_terminal_id"] = operation_device(request)
        await db.orders.insert_one(dict(receipt), session=session)
        share["confirmed_cents"] += body.amount_cents
        share["revision"] += 1
        share["payments"].append({"id": receipt["id"], "number": number, "amount_cents": body.amount_cents,
                                  "refunded_cents": 0, "net_cost_cents": cost, "refunds": [],
                                  "methods": {key: money_cents(value) for key, value in method_totals([receipt], with_brand=True).items()}})
        await update_division(order, division, user, event, session)
        return {"division": division, "receipt": receipt}

    async with cash_register_gate(user["id"]):
        return await run_operation(request, user, "bill_share_payment", [order_id, share_id], body, apply)


@router.post("/orders/{order_id}/bill-division/{share_id}/payments/{payment_id}/refund")
async def refund_share(order_id: str, share_id: str, payment_id: str, body: ShareRefund,
                       request: Request, user: dict = Depends(require("caixa"))):
    require_reference(request)
    auth = await cancel_authorizer(user, body.manager_pin)

    async def apply(session):
        order = await division_order(order_id, session=session)
        division = order["bill_division"]
        share = share_at(division, share_id, body.share_revision)
        payment = next((entry for entry in share["payments"] if entry["id"] == payment_id), None)
        receipt = await db.orders.find_one({"id": payment_id, "parent_order_id": order_id,
                                            "bill_share_id": share_id}, {"_id": 0}, session=session)
        if not payment or not receipt:
            raise HTTPException(404, "Recibo não pertence a esta cota.")
        available = money_cents(method_totals([receipt], with_brand=True).get(body.method, 0))
        if body.amount_cents > available:
            raise HTTPException(409, "Estorno maior que o saldo disponível neste método.")
        original = await db.cash_sessions.find_one({"id": receipt["cash_session_id"]}, session=session)
        if not original:
            raise HTTPException(409, "Caixa original indisponível.")
        cash = original if original["status"] == "aberto" else await current_cash(**cash_scope(user), session=session)
        if not cash:
            raise HTTPException(409, "Abra o caixa para registrar estorno de outro turno.")
        if cash.get("opened_by_id") not in (None, user["id"]) and user["role"] != "admin":
            raise HTTPException(403, "Opere no caixa responsável por este pagamento.")
        await claim_cash(cash, session=session)
        method, _, brand = body.method.partition(":")
        reason = body.reason.strip()
        if len(reason) < 3:
            raise HTTPException(400, "Informe o motivo do estorno.")
        refund = Refund(item_name=share["name"], amount=body.amount_cents / 100, method=method,
                        brand=brand or None, reason=reason, by_name=user["name"], at=now()).model_dump()
        new_amount = money_cents(receipt["total"]) - body.amount_cents
        new_cost = payment["net_cost_cents"] * new_amount // money_cents(receipt["total"])
        refund_id = uuid4().hex
        event = audit_event("bill_share_refunded", user, correlation=refund_id, authorized_by=auth,
                            reason=reason, values={"cents": body.amount_cents, "method": body.method, "payment_id": payment_id})
        result = await db.orders.update_one({"id": payment_id, "total": receipt["total"]},
            {"$set": {"total": new_amount / 100, "subtotal": new_amount / 100, "cmv": new_cost / 100},
             "$inc": {"refunded_total": refund["amount"]},
             "$push": {"refunds": refund, "audit_events": event}}, session=session)
        if not result.modified_count:
            raise HTTPException(409, "Recibo alterado. Confira antes de estornar.")
        if cash["id"] != original["id"]:
            await record_refund_adjustment(receipt, cash["id"], {body.method: refund["amount"]},
                                           refund_id, user, reason, session=session)
        entry = {"id": refund_id, "payment_id": payment_id, "share_id": share_id, "order_id": order_id,
                 "cash_session_id": cash["id"], "source_cash_session_id": original["id"],
                 "operator_id": user["id"], "terminal_id": operation_device(request),
                 "amount_cents": body.amount_cents, "method": body.method, "reason": reason, "at": now()}
        payment["net_cost_cents"] = new_cost
        payment["refunded_cents"] += body.amount_cents
        payment["methods"][body.method] = available - body.amount_cents
        payment["refunds"].append(entry)
        share["confirmed_cents"] -= body.amount_cents
        share["refunded_cents"] += body.amount_cents
        share["revision"] += 1
        await update_division(order, division, user, event, session)
        return {"division": division, "refund": entry}

    async with cash_register_gate(user["id"]):
        payload = body.model_dump(exclude={"manager_pin"})
        return await run_operation(request, user, "bill_share_refund", [order_id, share_id, payment_id], payload, apply)


@router.post("/orders/{order_id}/bill-division/release")
async def release_division(order_id: str, request: Request, user: dict = Depends(require("caixa"))):
    require_reference(request)

    async def apply(session):
        order = await division_order(order_id, session=session)
        division = order["bill_division"]
        if division_balance(division) or await has_pending_table_tickets(order_id, session=session):
            raise HTTPException(409, "Confira o saldo e a entrega da produção antes de liberar.")
        if not division["released"]:
            await update_division(order, division, user, audit_event("bill_division_released", user), session)
        return division

    return await run_operation(request, user, "bill_division_release", order_id, {}, apply)


@router.post("/orders/{order_id}/bill-division/cancel")
async def cancel_division(order_id: str, request: Request, user: dict = Depends(require("caixa"))):
    require_reference(request)

    async def apply(session):
        order = await division_order(order_id, session=session)
        division = order["bill_division"]
        if any(share["payments"] for share in division["shares"]):
            raise HTTPException(409, "Divisão com histórico financeiro não pode ser desfeita.")
        result = await db.orders.update_one({"id": order_id, "status": "em_quitacao", "bill_division.version": division["version"]},
            {"$set": {"status": "aberto"}, "$unset": {"bill_division": "", "bill_balance_cents": ""}, "$push": {
                "audit_events": audit_event("bill_division_cancelled", user, correlation=division["id"])
            }}, session=session)
        if not result.modified_count:
            raise HTTPException(409, "A divisão mudou. Atualize antes de desmanchar.")
        await db.tables.update_one({"id": division["table_id"], "order_id": order_id},
                                   {"$unset": {"bill_division_id": ""}}, session=session)
        return {"cancelled": True}

    return await run_operation(request, user, "bill_division_cancel", order_id, {}, apply)
