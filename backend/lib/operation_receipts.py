"""Commit an operation and its idempotency receipt in the same Mongo transaction."""
import asyncio
import hashlib
import json
import os
import re
from datetime import datetime, timezone

from fastapi import HTTPException, Request
from fastapi.encoders import jsonable_encoder
from pymongo.errors import DuplicateKeyError, PyMongoError

from lib.db import db
from lib.smart_devices import absent_receipt, mark_verified_receipt, scope
from lib.sync_identity import sync_context

REFERENCE = re.compile(r"[A-Za-z0-9_-]{16,128}")


async def with_order_transaction(operation, *, required=False, database=None):
    database = db if database is None else database
    topology = await database.command("hello")
    if topology.get("setName") or topology.get("msg") == "isdbgrid":
        for attempt in range(3):
            try:
                async with await database.client.start_session() as session:
                    return await session.with_transaction(operation)
            except PyMongoError as error:
                if (attempt == 2 or error.has_error_label("UnknownTransactionCommitResult")
                        or not error.has_error_label("TransientTransactionError")):
                    raise
                await asyncio.sleep(0.01 * (2 ** attempt))
    if required:
        raise HTTPException(503, "Esta operação requer um banco com transações habilitadas.")
    return await operation(None)


def digest(value):
    canonical = json.dumps(value, sort_keys=True, separators=(",", ":"), ensure_ascii=False, allow_nan=False)
    return hashlib.sha256(canonical.encode()).hexdigest()


async def receipt_key(user, reference):
    if not REFERENCE.fullmatch(reference):
        raise HTTPException(422, "Referência de operação inválida.")
    identity = scope(await sync_context(user))
    return digest([identity, user["id"], reference]), identity


def operation_device(request: Request | None) -> str | None:
    return getattr(request.state, "smart_sync_device", None) if request is not None else None


async def claim_operation_device(request, identity, session):
    device = operation_device(request)
    if not device:
        return
    if session is None:
        raise HTTPException(503, "Dispositivos cadastrados exigem transações para registrar a operação.")
    # Revocation and the operation contend on one document. A retried transaction
    # checks the new state if revocation committed first.
    active = await db.smart_sync_devices.update_one(
        {"id": device, **identity, "status": "authorized"},
        {"$inc": {"transaction_sequence": 1}}, session=session)
    if not active.matched_count:
        raise HTTPException(403, "Dispositivo sem autorização do Smart Sync.")


async def with_device_transaction(operation, request, user):
    if not operation_device(request):
        return await with_order_transaction(operation)
    identity = scope(await sync_context(user))

    async def execute(session):
        await claim_operation_device(request, identity, session)
        return await operation(session)

    return await with_order_transaction(execute, required=True)


async def run_operation(request: Request | None, user, kind, target, body, apply, *, legacy=None):
    reference = request.headers.get("Idempotency-Key") if request is not None else None
    if reference is None:
        if request is not None and os.environ.get("APOLLO_REQUIRE_OPERATION_KEYS") == "1":
            raise HTTPException(428, "Envie a referência persistente da operação. Atualize o Apollo.")
        return await (legacy() if legacy else with_order_transaction(apply))
    key, identity = await receipt_key(user, reference)
    try:
        fingerprint = digest([kind, target, jsonable_encoder(body)])
    except ValueError as error:
        raise HTTPException(422, "Dados da operação inválidos.") from error

    def replay(receipt):
        if receipt["fingerprint"] != fingerprint:
            raise HTTPException(409, "Referência reutilizada com dados diferentes. Solicite conciliação.")
        return receipt["result"]

    async def execute(session):
        await claim_operation_device(request, identity, session)
        receipt = await db.operation_receipts.find_one({"_id": key}, session=session)
        restore = await db.settings.find_one({"_id": "smart_sync_last_restore"}, session=session)
        if restore and restore.get("operation_ready") is False:
            raise HTTPException(503, "Restauração em andamento. Preserve a referência da operação.")
        epoch = (restore or {}).get("operation_epoch")
        if receipt:
            if restore and (not epoch or receipt.get("epoch") != epoch):
                raise HTTPException(409, "Recibo anterior à restauração. Solicite conciliação.")
            return replay(receipt)
        if restore:
            # Fresh intents use a reference issued after the current recovery
            # epoch. References from an earlier state require reconciliation.
            if not epoch or not reference.startswith(f"{epoch}_"):
                raise HTTPException(409, "Recibo ausente após restauração. Solicite conciliação.")
        result = await apply(session)
        await db.operation_receipts.insert_one({
            "_id": key, **identity, "actor_id": user["id"], "reference": reference,
            "kind": kind, "fingerprint": fingerprint, "result": jsonable_encoder(result), "epoch": epoch,
            "confirmed_at": datetime.now(timezone.utc),
        }, session=session)
        return result

    try:
        result = await with_order_transaction(execute, required=True)
    except DuplicateKeyError:
        # Recovery must obey the same device authorization and restore checks
        # as the normal transaction, even when another writer won the race.
        async def recover(session):
            await claim_operation_device(request, identity, session)
            receipt = await db.operation_receipts.find_one({"_id": key}, session=session)
            if receipt is None:
                raise HTTPException(409, "Operação concorrente. Consulte o estado antes de tentar novamente.")
            restore = await db.settings.find_one({"_id": "smart_sync_last_restore"}, session=session)
            if restore and (restore.get("operation_ready") is False or not restore.get("operation_epoch")
                            or receipt.get("epoch") != restore["operation_epoch"]):
                raise HTTPException(409, "Recibo anterior à restauração. Solicite conciliação.")
            return replay(receipt)
        result = await with_order_transaction(recover, required=True)
    except PyMongoError as error:
        if error.has_error_label("UnknownTransactionCommitResult"):
            raise HTTPException(503, "Confirmação desconhecida. Consulte o recibo antes de continuar.") from error
        raise
    await mark_verified_receipt(request, reference, kind)
    return result


async def checked_receipt_epoch(receipt):
    restore = await db.settings.find_one({"_id": "smart_sync_last_restore"}, {"operation_epoch": 1, "operation_ready": 1})
    if restore and (restore.get("operation_ready") is False or not restore.get("operation_epoch")
                    or receipt.get("epoch") != restore["operation_epoch"]):
        raise HTTPException(409, "Recibo anterior à restauração. Solicite conciliação.")


async def operation_state(user, reference):
    key, _ = await receipt_key(user, reference)
    receipt = await db.operation_receipts.find_one({"_id": key}, {"_id": 0, "kind": 1, "confirmed_at": 1, "epoch": 1})
    if receipt is None:
        return await absent_receipt()
    await checked_receipt_epoch(receipt)
    return {"state": "confirmed", "reference": reference, "kind": receipt["kind"],
            "confirmed_at": receipt["confirmed_at"]}
