"""Smart Sync controls. Business authorization stays with the original routers."""
import secrets
import uuid
from datetime import datetime, timedelta, timezone
from typing import Literal

from fastapi import APIRouter, Depends, HTTPException, Request, Response
from pydantic import BaseModel, ConfigDict, Field
from pymongo.errors import DuplicateKeyError

from lib.auth import current_user, require, require_recent_admin, session_identity
from lib.db import db
from lib.operation_receipts import operation_state, with_order_transaction
from lib.smart_devices import COOKIE, device_key, scope
from lib.sync_identity import sync_context
from routers.access_recovery import digest, throttle
from routers.mfa import set_cookie

router = APIRouter(prefix="/smart-sync")
SAFE = {"_id": 0, "proof_hash": 0}
COUNTER = {"ge": 0, "le": 100_000}


def now():
    return datetime.now(timezone.utc)


def event(action: str, actor: str) -> dict:
    return {"action": action, "actor_id": actor, "at": now()}


class DeviceIn(BaseModel):
    model_config = ConfigDict(str_strip_whitespace=True, extra="forbid")
    name: str = Field(min_length=1, max_length=60)
    kind: Literal["windows", "pwa", "android", "ios", "tablet", "web"]
    build: str | None = Field(default=None, pattern=r"^[a-f0-9]{40}$")
    version: str | None = Field(default=None, max_length=32)


async def own_device(request: Request, user: dict):
    identity = scope(await sync_context(user))
    key = device_key(request)
    return (await db.smart_sync_devices.find_one({**identity, "proof_hash": key}, SAFE) if key else None)


@router.get("/device")
async def device_state(request: Request, response: Response, user: dict = Depends(current_user)):
    response.headers["Cache-Control"] = "no-store"
    device = await own_device(request, user)
    return {"device": {key: device[key] for key in ("id", "name", "kind", "status")} if device else None}


@router.post("/device", status_code=201)
async def register(body: DeviceIn, request: Request, response: Response):
    user, session = await session_identity(request)
    bound = session.get("device_key")
    if bound is not None and bound != device_key(request):
        raise HTTPException(
            403, "Esta sessão pertence a outro dispositivo. Entre novamente.",
            headers={"Cache-Control": "no-store"},
        )
    identity = scope(await sync_context(user))
    previous = await own_device(request, user)
    if previous and previous["status"] != "revoked":
        raise HTTPException(409, "Já existe um cadastro neste dispositivo.")
    await throttle(f"smart-register:{identity['server_id']}:{user['id']}", 6)
    token = secrets.token_urlsafe(32)
    identifier = uuid.uuid4().hex
    row = {"id": identifier, **identity, **body.model_dump(), "proof_hash": digest(token),
           "status": "pending", "created_at": now(), "registered_by": user["id"],
           "replaces": previous["id"] if previous else None,
           "events": [event("registered", user["id"])]}
    await db.smart_sync_devices.insert_one(row)
    binding = await db.sessions.update_one({"_id": session["_id"], "device_key": bound},
                                          {"$set": {"device_key": row["proof_hash"]}})
    if not binding.matched_count:
        await db.smart_sync_devices.delete_one({"id": identifier, "status": "pending"})
        raise HTTPException(409, "A sessão mudou. Entre novamente.")
    response.headers["Cache-Control"] = "no-store"
    set_cookie(response, COOKIE, token, 365 * 86400)
    return {"id": identifier, "status": "pending"}


class Observation(BaseModel):
    model_config = ConfigDict(extra="forbid")
    pending: int = Field(default=0, **COUNTER)
    review: int = Field(default=0, **COUNTER)
    sending: bool = False


@router.post("/heartbeat")
async def heartbeat(body: Observation, request: Request, response: Response, user: dict = Depends(current_user)):
    device = await own_device(request, user)
    response.headers["Cache-Control"] = "no-store"
    stamp = now()
    if device and device["status"] != "revoked":
        last = device.get("last_seen_at")
        if not last or stamp - last >= timedelta(seconds=20):
            update = {"$set": {"last_seen_at": stamp, "last_operator_id": user["id"],
                               "observation": body.model_dump()}}
            if not last or stamp - last >= timedelta(seconds=180):
                update["$push"] = {"events": {"$each": [event("connected", user["id"])], "$slice": -50}}
            await db.smart_sync_devices.update_one(
                {"id": device["id"], "status": device["status"], "last_seen_at": last}, update)
    identity = scope(await sync_context(user))
    policy = await db.smart_sync_policy.find_one(identity, {"interval_seconds": 1}) if device else None
    confirmed = device.get("last_confirmed_at") if device and device.get("last_receipt_operator_id") == user["id"] else None
    return {"contact_at": stamp, "confirmed_at": confirmed, "interval_seconds": (policy or {}).get("interval_seconds", 30),
            "device_status": device["status"] if device else "unregistered"}


class DeviceUpdate(BaseModel):
    status: Literal["authorized", "revoked"] | None = None
    name: str | None = Field(default=None, min_length=1, max_length=60)


@router.put("/devices/{identifier}")
async def update_device(identifier: str, body: DeviceUpdate, admin: dict = Depends(require_recent_admin)):
    identity = scope(await sync_context(admin))
    changes = body.model_dump(exclude_none=True)
    if not changes:
        raise HTTPException(400, "Informe o nome ou a autorização.")
    query = {**identity, "id": identifier, "status": {"$ne": "revoked"}}
    result = await db.smart_sync_devices.update_one(query, {"$set": changes, "$push": {
        "events": {"$each": [event(body.status or "renamed", admin["id"])], "$slice": -50}}})
    if not result.matched_count:
        raise HTTPException(404, "Dispositivo indisponível.")
    return {"ok": True}


class Policy(BaseModel):
    enforced: bool
    interval_seconds: int = Field(default=30, ge=20, le=120)
    unstable_seconds: int = Field(default=90, ge=45, le=600)
    disconnected_seconds: int = Field(default=180, ge=90, le=900)
    backlog_threshold: int = Field(default=20, ge=1, le=10000)


@router.put("/policy")
async def change_policy(body: Policy, request: Request, admin: dict = Depends(require_recent_admin)):
    identity = scope(await sync_context(admin))
    if not body.interval_seconds < body.unstable_seconds < body.disconnected_seconds:
        raise HTTPException(400, "Informe limites crescentes de contato, instabilidade e desconexão.")
    if body.enforced:
        device = await own_device(request, admin)
        if not device or device["status"] != "authorized":
            raise HTTPException(409, "Autorize este dispositivo antes de exigir registro.")
    await db.smart_sync_policy.update_one(identity, {"$set": body.model_dump(), "$push": {
        "events": {"$each": [event("policy_changed", admin["id"])], "$slice": -50}}}, upsert=True)
    return body


class ReviewIn(BaseModel):
    reference: str = Field(min_length=8, max_length=128, pattern=r"^[A-Za-z0-9._:-]+$")
    kind: Literal["sale", "table_items", "offline_table", "operation"]
    reason: Literal["refused", "unknown", "conflict", "access", "restored"]


@router.post("/reviews", status_code=202)
async def request_review(body: ReviewIn, request: Request, user: dict = Depends(current_user)):
    identity = await sync_context(user)
    await throttle(f"smart-review:{identity['server_id']}:{user['id']}", 20)
    identifier = digest("|".join([identity["server_id"], identity["establishment_id"], user["id"], body.kind, body.reference]))
    row = {**identity, **body.model_dump(), "device_id": getattr(request.state, "smart_sync_device", None),
           "status": "open", "at": now(), "events": [event("requested", user["id"])]}
    try:
        await db.smart_sync_reviews.update_one({"_id": identifier}, {"$setOnInsert": row}, upsert=True)
    except DuplicateKeyError:
        pass
    return {"id": identifier, "status": "received"}


class Resolution(BaseModel):
    decision: Literal["reviewed", "retain", "confirmed"]


async def verify_review_receipt(row, identity, session):
    actor_id, reference = row["operator_id"], row["reference"]
    if row["kind"] == "operation":
        marker = await db.settings.find_one(
            {"_id": "smart_sync_last_restore"}, {"operation_epoch": 1, "operation_ready": 1}, session=session)
        result = None
        if not marker or (marker.get("operation_ready") is not False and marker.get("operation_epoch")):
            result = await db.operation_receipts.find_one({
                **identity, "actor_id": actor_id, "reference": reference,
                "epoch": (marker or {}).get("operation_epoch"),
            }, {"kind": 1, "confirmed_at": 1}, session=session)
        if result:
            return {"kind": result["kind"], "at": result["confirmed_at"]}
    elif row["kind"] == "sale":
        result = await db.orders.find_one({
            "client_ref": reference, "waiter_id": actor_id, "status": "pago",
            "stock_completion": "complete", "request_fingerprint": {"$type": "string"},
        }, {"paid_at": 1}, session=session)
        if result:
            return {"kind": "sale", "at": result["paid_at"]}
    raise HTTPException(409, "Nenhum recibo compatível foi confirmado. Preserve a solicitação para revisão.")


@router.put("/reviews/{identifier}")
async def resolve_review(identifier: str, body: Resolution, admin: dict = Depends(require_recent_admin)):
    identity = scope(await sync_context(admin))
    query = {**identity, "_id": identifier, "status": "open"}

    async def apply(session):
        options = {"session": session} if session is not None else {}
        audit = event(body.decision, admin["id"])
        fields = {"status": body.decision}
        if body.decision == "confirmed":
            row = await db.smart_sync_reviews.find_one(query, **options)
            if not row:
                raise HTTPException(409, "Conciliação indisponível ou já analisada.")
            # The transaction links the review to a known confirmation. It never
            # issues a replacement charge or alters the original payment.
            fields["verified_receipt"] = await verify_review_receipt(row, identity, session)
        result = await db.smart_sync_reviews.update_one(
            query, {"$set": fields, "$push": {"events": audit}}, **options)
        if not result.modified_count:
            raise HTTPException(409, "Conciliação indisponível ou já analisada.")
        return {"status": body.decision}

    if body.decision == "confirmed":
        return await with_order_transaction(apply, required=True)
    return await apply(None)


@router.get("/dashboard")
async def dashboard(response: Response, admin: dict = Depends(require())):
    identity = scope(await sync_context(admin))
    policy = Policy.model_validate(await db.smart_sync_policy.find_one(identity) or {"enforced": False})
    devices = await db.smart_sync_devices.find(identity, SAFE).sort("created_at", -1).limit(200).to_list(200)
    stamp = now()
    for device in devices:
        last = device.get("last_seen_at")
        elapsed = (stamp - last).total_seconds() if last else None
        device["connection"] = ("blocked" if device["status"] == "revoked" else "unknown" if elapsed is None
                                else "offline" if elapsed >= policy.disconnected_seconds
                                else "unstable" if elapsed >= policy.unstable_seconds else "online")
    reviews = await db.smart_sync_reviews.find(identity).sort("at", -1).limit(100).to_list(100)
    for row in reviews:
        row["id"] = row.pop("_id")
    print_agents = []
    if not admin.get("tenant_id"):
        print_agents = await db.print_agents.find({}, {"_id": 0, "id": 1, "name": 1, "station": 1, "active": 1,
                                                     "last_seen": 1, "last_outcome": 1, "last_outcome_at": 1, "runtime": 1}).limit(100).to_list(100)
    restored = await db.settings.find_one({"_id": "smart_sync_last_restore"}, {"at": 1, "operation_epoch": 1})
    receipt_query = {**identity, "epoch": (restored or {}).get("operation_epoch")}
    receipts = await db.operation_receipts.find(receipt_query, {"_id": 0, "reference": 1, "kind": 1,
        "confirmed_at": 1, "actor_id": 1}).sort("confirmed_at", -1).limit(30).to_list(30)
    alerts = []
    for device in devices:
        observation = device.get("observation") or {}
        if device["status"] == "authorized" and device["connection"] in {"unstable", "offline"}:
            alerts.append({"kind": "contact", "source": device["name"], "at": device.get("last_seen_at")})
        if observation.get("pending", 0) >= policy.backlog_threshold:
            alerts.append({"kind": "backlog", "source": device["name"], "at": device.get("last_seen_at")})
    for agent in print_agents:
        if agent.get("active") and agent.get("last_outcome") == "indeterminate":
            alerts.append({"kind": "print", "source": agent["name"], "at": agent.get("last_outcome_at")})
    backup = None
    if not admin.get("tenant_id"):
        from routers.serverbackup import cloud_backup_status
        cloud = cloud_backup_status(admin)
        backup = {"status": cloud["status"], "latest": cloud["latest"], "last_restore": cloud["last_restore"]}
        if cloud["status"] in {"failed", "overdue", "unavailable"}:
            alerts.append({"kind": "backup", "source": "Backup externo",
                           "at": cloud["history"][0].at if cloud["history"] else None})
    response.headers["Cache-Control"] = "no-store"
    return {"at": stamp, "database": "reachable", "policy": policy, "devices": devices, "reviews": reviews,
            "total_devices": await db.smart_sync_devices.count_documents(identity),
            "print_agents": print_agents, "last_restore": (restored or {}).get("at"),
            "receipts": receipts, "alerts": alerts, "backup": backup}

class OperationLookup(BaseModel):
    reference: str = Field(min_length=16, max_length=128)


@router.get("/operations/epoch")
async def receipt_epoch(response: Response, user: dict = Depends(current_user)):
    response.headers["Cache-Control"] = "no-store"
    key = {"_id": "smart_sync_last_restore"}
    projection = {"operation_epoch": 1, "operation_ready": 1}
    marker = await db.settings.find_one(key, projection)
    if marker and marker.get("operation_ready") is not False and not marker.get("operation_epoch"):
        # Upgrade markers written by P64.12 without reauthorizing old references.
        marker = await db.settings.find_one_and_update(
            {**key, "operation_epoch": None, "operation_ready": {"$ne": False}},
            {"$set": {"operation_epoch": uuid.uuid4().hex}}, projection=projection, return_document=True)
        if not marker:
            marker = await db.settings.find_one(key, projection)
    if marker and (marker.get("operation_ready") is False or not marker.get("operation_epoch")):
        raise HTTPException(503, "Restauração em andamento.", headers={"Cache-Control": "no-store"})
    return {"epoch": marker.get("operation_epoch") if marker else None, **await sync_context(user)}


@router.post("/operations/lookup")
async def lookup_operation(body: OperationLookup, response: Response, user: dict = Depends(current_user)):
    response.headers["Cache-Control"] = "no-store"
    return await operation_state(user, body.reference)
