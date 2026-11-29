"""Credential recovery. Public protocols and temporary proof have distinct lifetimes."""
import hashlib
import hmac
import os
import secrets
from datetime import timedelta
from typing import Literal

from fastapi import APIRouter, Depends, HTTPException, Request, Response
from pydantic import BaseModel, ConfigDict, Field
from pymongo import ReturnDocument
from pymongo.errors import DuplicateKeyError

from lib.auth import COOKIE, pin_in_use, require, require_recent_admin, revoke_session, secure_hash_pin, verify_pin
from lib.db import db
from lib.mfa import NO_STORE
from lib.work_access import enforce_work_access, now
from routers.mfa import set_cookie

router = APIRouter()
RECOVERY_COOKIE = "pdv_recovery_exchange"
LIFETIME = timedelta(minutes=15)


def digest(value: str) -> str:
    return hashlib.sha256(value.encode()).hexdigest()


class RecoveryRequest(BaseModel):
    model_config = ConfigDict(str_strip_whitespace=True)
    username: str = Field(min_length=1, max_length=128)
    reason: str = Field(min_length=3, max_length=300)


class Review(BaseModel):
    decision: Literal["analyze", "verify", "refuse", "authorize"]
    identity_verified: bool = False


class Issue(BaseModel):
    kind: Literal["password", "pin"]


class Exchange(BaseModel):
    protocol: str = Field(pattern=r"^[0-9a-f]{32}$")
    credential: str = Field(pattern=r"^[A-Za-z0-9_-]{43}$")


class Replacement(BaseModel):
    credential: str = Field(min_length=4, max_length=72)


async def throttle(key: str, maximum: int) -> None:
    stamp = now()
    counter = f"access:{digest(key)}:{int(stamp.timestamp()) // 900}"
    query = {"_id": counter}
    update = {"$inc": {"attempts": 1}, "$setOnInsert": {"expires_at": stamp + timedelta(minutes=30)}}
    try:
        doc = await db.login_attempts.find_one_and_update(query, update, upsert=True,
                                                         return_document=ReturnDocument.AFTER)
    except DuplicateKeyError:
        doc = await db.login_attempts.find_one_and_update(query, update, return_document=ReturnDocument.AFTER)
    if doc["attempts"] > maximum:
        raise HTTPException(429, "Muitas tentativas. Tente novamente mais tarde.", headers=NO_STORE)


def event(action: str, actor: str, result: str = "applied") -> dict:
    return {"action": action, "actor_id": actor, "at": now(), "result": result}


@router.post("/auth/access-recovery/requests", status_code=202)
async def request_recovery(body: RecoveryRequest, request: Request, response: Response):
    address = request.client.host if request.client else ""
    username = body.username.lower()
    await throttle(f"request-address:{address}", 15)
    await throttle(f"request-user:{username}", 3)
    protocol = secrets.token_hex(16)
    submitted = event("requested", "public", "received")
    await db.access_requests.insert_one({"_id": protocol, "username": username, "reason": body.reason,
                                         "status": "received", "at": submitted["at"], "events": [submitted]})
    response.headers.update(NO_STORE)
    return {"protocol": protocol, "message": "Solicitação recebida. Guarde o protocolo para falar com a administração."}


@router.get("/access-recovery/requests")
async def list_requests(response: Response, _: dict = Depends(require())):
    response.headers.update(NO_STORE)
    rows = await db.access_requests.find().sort("at", -1).limit(100).to_list(100)
    for row in rows:
        row["protocol"] = row.pop("_id")
    return rows


TRANSITIONS = {
    "analyze": (["received"], "review"),
    "verify": (["received", "review"], "verification"),
    "refuse": (["received", "review", "verification", "authorized"], "refused"),
    "authorize": (["review", "verification"], "authorized"),
}


@router.put("/access-recovery/requests/{protocol}")
async def review_request(protocol: str, body: Review, actor: dict = Depends(require())):
    if body.decision == "authorize" and not body.identity_verified:
        raise HTTPException(400, "Confirme a verificação de identidade antes de autorizar.")
    previous, status = TRANSITIONS[body.decision]
    changed = await db.access_requests.update_one(
        {"_id": protocol, "status": {"$in": previous}},
        {"$set": {"status": status}, "$push": {"events": event(body.decision, actor["id"], status)}})
    if not changed.modified_count:
        raise HTTPException(409, "A solicitação mudou ou a decisão não se aplica.")
    return {"status": status}


def laboratory_delivery(request: Request) -> bool:
    # Only a same-origin laboratory browser on loopback may receive the one-time
    # code. External delivery requires a separate verified-channel implementation.
    return (os.environ.get("APOLLO_ACCESS_LAB_DELIVERY") == "1"
            and db.name.startswith(("apollo_p40_browser_", "apollo_restore_test_"))
            and request.client is not None and request.client.host in ("127.0.0.1", "::1")
            and request.url.hostname in ("127.0.0.1", "::1", "localhost"))


def account_version(employee: dict) -> dict:
    return {"id": employee["id"], "active": True, "credential_version": employee.get("credential_version")}


async def audit_expiration(employee: dict, grant: dict) -> None:
    if grant["expires_at"] <= now() and grant["state"] in ("issued", "used"):
        await db.employees.update_one(
            {**account_version(employee), "access_recovery.protocol": grant["protocol"],
             "access_recovery.state": grant["state"], "access_recovery.expires_at": grant["expires_at"]},
            {"$set": {"access_recovery.state": f"{grant['state']}_expired"},
             "$push": {"access_recovery_audit": {**event("expired", "system", "blocked"),
                                                 "protocol": grant["protocol"]}}})


@router.post("/access-recovery/requests/{protocol}/issue")
async def issue(protocol: str, body: Issue, request: Request, response: Response,
                actor: dict = Depends(require_recent_admin)):
    if not laboratory_delivery(request):
        raise HTTPException(503, "Canal seguro de entrega indisponível.", headers=NO_STORE)
    row = await db.access_requests.find_one({"_id": protocol, "status": "authorized"})
    if not row:
        raise HTTPException(409, "Solicitação sem autorização de emissão.")
    targets = await db.employees.find({"username": row["username"]}).limit(2).to_list(2)
    if len(targets) != 1:
        raise HTTPException(409, "Confirme o identificador antes de emitir.")
    employee = targets[0]
    if employee["role"] == "admin" and (actor.get("platform_role") != "superadmin" or
                                       actor["id"] == employee["id"] or body.kind != "password"):
        raise HTTPException(403, "A recuperação desta conta exige outro superadministrador.")
    await enforce_work_access(employee)
    if employee.get("access_recovery"):
        await audit_expiration(employee, employee["access_recovery"])
    claimed = await db.access_requests.update_one(
        {"_id": protocol, "status": "authorized"},
        {"$set": {"status": "issuing"}, "$push": {"events": event("issuance_started", actor["id"])}})
    if not claimed.modified_count:
        raise HTTPException(409, "Solicitação já processada.")
    temporary = secrets.token_urlsafe(32)
    version = secrets.token_hex(16)
    expires = now() + LIFETIME
    grant = {"protocol": protocol, "kind": body.kind, "hash": digest(temporary), "expires_at": expires, "state": "issued"}
    result = await db.employees.update_one(
        account_version(employee),
        {"$set": {"access_recovery": grant, "credential_version": version},
         "$push": {"access_recovery_audit": {"$each": [
             {**event("issued", actor["id"]), "protocol": protocol},
             {**event("sessions_revoked", actor["id"]), "protocol": protocol}]}}})
    if not result.modified_count:
        await db.access_requests.update_one({"_id": protocol, "status": "issuing"},
                                           {"$set": {"status": "authorized"},
                                            "$push": {"events": event("issue", actor["id"], "conflict")}})
        raise HTTPException(409, "A conta mudou. Revise a autorização.")
    await db.sessions.delete_many({"employee_id": employee["id"], "credential_version": employee.get("credential_version")})
    await db.access_requests.update_one({"_id": protocol, "status": "issuing"},
                                       {"$set": {"status": "issued", "employee_id": employee["id"]},
                                        "$push": {"events": event("issued", actor["id"])}})
    response.headers.update(NO_STORE)
    return {"credential": temporary, "expires_at": expires, "delivery": "laboratory"}


async def update_grant(employee: dict, grant: dict, state: str, proof: str, update: dict):
    return await db.employees.update_one(
        {**account_version(employee), "access_recovery.protocol": grant["protocol"],
         "access_recovery.state": state, "access_recovery.hash": digest(proof),
         "access_recovery.expires_at": {"$gt": now()}},
        update,
    )


@router.post("/auth/access-recovery/exchange")
async def exchange(body: Exchange, request: Request, response: Response):
    address = request.client.host if request.client else ""
    await throttle(f"exchange-address:{address}", 25)
    await throttle(f"exchange-protocol:{body.protocol}", 8)
    employee = await db.employees.find_one({"access_recovery.protocol": body.protocol})
    invalid = HTTPException(401, "Credencial temporária inválida, expirada ou já utilizada.", headers=NO_STORE)
    if not employee:
        raise invalid
    grant = employee["access_recovery"]
    if grant["state"] != "issued" or not hmac.compare_digest(grant["hash"], digest(body.credential)):
        raise invalid
    await audit_expiration(employee, grant)
    if grant["expires_at"] <= now():
        raise invalid
    await enforce_work_access(employee)
    exchange_token = secrets.token_urlsafe(32)
    version = secrets.token_hex(16)
    result = await update_grant(employee, grant, "issued", body.credential, {
        "$set": {"access_recovery": {**grant, "state": "used", "hash": digest(exchange_token),
                                     "expires_at": now() + LIFETIME},
                 "recovery_required": True, "credential_version": version},
        "$push": {"access_recovery_audit": {"$each": [
            {**event("used", employee["id"]), "protocol": body.protocol},
            {**event("sessions_revoked", employee["id"]), "protocol": body.protocol}]}}})
    if not result.modified_count:
        raise invalid
    await revoke_session(request.cookies.get(COOKIE))
    await db.sessions.delete_many({"employee_id": employee["id"], "credential_version": employee.get("credential_version")})
    response.delete_cookie(COOKIE, path="/")
    set_cookie(response, RECOVERY_COOKIE, exchange_token, int(LIFETIME.total_seconds()))
    return {"kind": grant["kind"]}


@router.post("/auth/access-recovery/replace")
async def replace(body: Replacement, request: Request, response: Response):
    token = request.cookies.get(RECOVERY_COOKIE)
    employee = await db.employees.find_one({"access_recovery.hash": digest(token), "access_recovery.state": "used"}) if token else None
    if not employee:
        raise HTTPException(401, "Troca de credencial indisponível.", headers=NO_STORE)
    grant = employee["access_recovery"]
    await audit_expiration(employee, grant)
    if grant["expires_at"] <= now():
        raise HTTPException(401, "Troca de credencial expirada.", headers=NO_STORE)
    await enforce_work_access(employee)
    value = body.credential
    if grant["kind"] == "pin":
        if not value.isascii() or not value.isdecimal() or not 4 <= len(value) <= 6:
            raise HTTPException(400, "Informe um PIN de quatro a seis dígitos.")
        if await pin_in_use(value):
            raise HTTPException(400, "Escolha um PIN ainda não utilizado.")
        field, encoded = "pin_hash", secure_hash_pin(value)
    else:
        if len(value) < 12 or len(value.encode()) > 72:
            raise HTTPException(400, "Use pelo menos 12 caracteres e até 72 bytes.")
        from lib.admin_access import admin_password_hash
        try:
            encoded = admin_password_hash(value)
        except ValueError as error:
            raise HTTPException(400, str(error)) from error
        if verify_pin(value, employee.get("password_hash")):
            raise HTTPException(400, "Escolha uma senha diferente da anterior.")
        field = "password_hash"
    result = await update_grant(employee, grant, "used", token, {
        "$set": {field: encoded, "credential_version": secrets.token_hex(16), "must_change_password": False},
        "$unset": {"access_recovery": "", "recovery_required": ""},
        "$push": {"access_recovery_audit": {**event("replaced", employee["id"]), "protocol": grant["protocol"]}}})
    if not result.modified_count:
        raise HTTPException(401, "Troca de credencial expirada ou já concluída.", headers=NO_STORE)
    await db.access_requests.update_one({"_id": grant["protocol"], "status": "issued"},
                                       {"$set": {"status": "completed"},
                                        "$push": {"events": event("replaced", employee["id"])}})
    response.delete_cookie(RECOVERY_COOKIE, path="/")
    response.headers.update(NO_STORE)
    return {"ok": True}


async def discard_exchange(request: Request, response: Response) -> None:
    token = request.cookies.get(RECOVERY_COOKIE)
    if token:
        await db.employees.update_one(
            {"access_recovery.hash": digest(token), "access_recovery.state": "used"},
            {"$set": {"access_recovery.state": "cancelled"},
             "$unset": {"access_recovery.hash": ""},
             "$push": {"access_recovery_audit": event("exchange_cancelled", "session", "revoked")}},
        )
        response.delete_cookie(RECOVERY_COOKIE, path="/")


@router.post("/auth/access-recovery/cancel")
async def cancel_exchange(request: Request, response: Response):
    await discard_exchange(request, response)
    response.headers.update(NO_STORE)
    return {"ok": True}


@router.get("/access-recovery/audit/{employee_id}")
async def recovery_audit(employee_id: str, response: Response, _: dict = Depends(require())):
    response.headers.update(NO_STORE)
    employee = await db.employees.find_one({"id": employee_id},
                                           {"_id": 0, "id": 1, "active": 1, "credential_version": 1,
                                            "access_recovery": 1, "access_recovery_audit": {"$slice": -100}})
    if not employee:
        raise HTTPException(404, "Colaborador não encontrado.")
    if employee.get("access_recovery"):
        await audit_expiration(employee, employee["access_recovery"])
        employee = await db.employees.find_one({"id": employee_id}, {"access_recovery_audit": {"$slice": -100}})
    return employee.get("access_recovery_audit", [])
