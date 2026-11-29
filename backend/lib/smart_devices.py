"""Proof of authorized device possession, independently of the operator session."""
import hashlib
from datetime import datetime, timezone

from fastapi import HTTPException, Request

from lib.db import db
from lib.sync_identity import sync_context

COOKIE = "pdv_sync_device"
DIAGNOSTIC = {"/api/smart-sync/device", "/api/smart-sync/heartbeat", "/api/auth/mfa/step-up", "/api/auth/mfa/status"}


def device_key(request: Request) -> str | None:
    token = request.cookies.get(COOKIE)
    return hashlib.sha256(token.encode()).hexdigest() if token else None


def scope(identity: dict) -> dict:
    return {key: identity[key] for key in ("server_id", "establishment_id")}


async def guard_device(request: Request, user: dict, session: dict) -> None:
    """Legacy sessions continue until the administrator activates enforcement."""
    path = getattr(getattr(request, "url", None), "path", "")
    if path in DIAGNOSTIC:
        return
    key = device_key(request)
    bound = session.get("device_key")
    protected = getattr(request, "method", "GET") in {"POST", "PUT", "PATCH", "DELETE"}
    if not protected and path != "/api/offline/table-profile":
        return
    identity = await sync_context(user)
    scoped = scope(identity)
    if not (key or bound):
        if not await db.smart_sync_policy.find_one({**scoped, "enforced": True}, {"_id": 1}):
            return
    device = await db.smart_sync_devices.find_one({**scoped, "proof_hash": key, "status": "authorized"}) if key else None
    if not device or (bound and bound != key):
        raise HTTPException(403, "Dispositivo sem autorização do Smart Sync.", headers={"Cache-Control": "no-store"})
    if not bound and "_id" in session:
        result = await db.sessions.update_one(
            {"_id": session["_id"], "device_key": None}, {"$set": {"device_key": key}})
        if not result.matched_count:
            raise HTTPException(409, "A sessão mudou. Entre novamente.")
    request.state.smart_sync_device = device["id"]
    request.state.smart_sync_operator = user["id"]


async def mark_verified_receipt(request: Request | None, reference: str, kind: str) -> None:
    identifier = getattr(request.state, "smart_sync_device", None) if request else None
    if not identifier:
        return
    from pymongo.errors import PyMongoError
    try:
        await db.smart_sync_devices.update_one({"id": identifier, "status": "authorized"}, {"$set": {
            "last_confirmed_at": datetime.now(timezone.utc), "last_receipt": reference, "receipt_kind": kind,
            "last_receipt_operator_id": request.state.smart_sync_operator}})
    except PyMongoError:
        # Receipt already exists and remains authoritative if telemetry is degraded.
        return


async def absent_receipt() -> dict:
    if await db.settings.find_one({"_id": "smart_sync_last_restore"}, {"_id": 1}):
        raise HTTPException(409, "Recibo ausente após restauração. Preserve a referência e solicite conciliação.")
    return {"state": "absent"}
