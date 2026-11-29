"""Short-lived password-authenticated challenges and administrative reauthentication."""
import hashlib
import os
import secrets
from datetime import timedelta
from typing import Literal

import pyotp
from fastapi import APIRouter, Depends, HTTPException, Request, Response
from pydantic import BaseModel, Field

from lib.auth import COOKIE, SESSION_HOURS, create_session, require, require_recent_admin, revoke_session, session_identity
from lib.db import db
from lib.work_access import enforce_work_access
from lib.mfa import (CHALLENGE_MINUTES, NO_STORE, RECENT_MINUTES, admin_match, audit, cipher, decrypt,
                     limit, now, recovery_hash, totp_counter, verify_totp)
from models.schemas import Employee

router = APIRouter(prefix="/auth/mfa")
CHALLENGE_COOKIE = "pdv_admin_challenge"


def set_cookie(response: Response, name: str, token: str, max_age: int) -> None:
    response.headers.update(NO_STORE)
    response.set_cookie(name, token, httponly=True, samesite="strict", max_age=max_age, path="/",
                        secure=os.environ.get("COOKIE_SECURE", "true").lower() != "false")


def challenge_id(request: Request) -> str:
    return hashlib.sha256(request.cookies.get(CHALLENGE_COOKIE, "").encode()).hexdigest()


async def issue_challenge(employee: dict, request: Request, response: Response) -> dict:
    box = cipher()
    token = secrets.token_urlsafe(32)
    mode = "challenge" if employee.get("mfa") else "enroll"
    challenge = {"_id": hashlib.sha256(token.encode()).hexdigest(),
                 "employee_id": employee["id"], "credential_version": employee.get("credential_version"),
                 "mode": mode, "expires_at": now() + timedelta(minutes=CHALLENGE_MINUTES)}
    if mode == "enroll":
        challenge["secret"] = box.encrypt(pyotp.random_base32().encode()).decode()
    await db.mfa_challenges.delete_one({"_id": challenge_id(request)})
    await db.mfa_challenges.insert_one(challenge)
    await revoke_session(request.cookies.get(COOKIE))
    response.delete_cookie(COOKIE, path="/")
    set_cookie(response, CHALLENGE_COOKIE, token, CHALLENGE_MINUTES * 60)
    await audit(f"{mode}_started", employee["id"])
    return {"mfa": mode}


async def pending(request: Request, mode: str) -> tuple[dict, dict]:
    challenge = await db.mfa_challenges.find_one(
        {"_id": challenge_id(request), "mode": mode, "expires_at": {"$gt": now()}})
    if challenge:
        employee = await db.employees.find_one(
            {"id": challenge["employee_id"], "role": "admin", "active": True,
             "credential_version": challenge.get("credential_version")})
        if employee and bool(employee.get("mfa")) == (mode == "challenge"):
            await enforce_work_access(employee)
            if not employee.get("recovery_required"):
                return challenge, employee
    raise HTTPException(401, "Desafio expirado. Entre novamente com usuário e senha.", headers=NO_STORE)


class CodeIn(BaseModel):
    code: str = Field(max_length=64)


class ChallengeIn(CodeIn):
    method: Literal["totp", "recovery"] = "totp"


@router.post("/enrollment")
async def enrollment(request: Request, response: Response):
    challenge, employee = await pending(request, "enroll")
    secret = decrypt(challenge["secret"])
    uri = pyotp.TOTP(secret).provisioning_uri(name=employee["username"], issuer_name="Apollo PDV")
    response.headers.update(NO_STORE)
    return {"secret": secret, "uri": uri}


async def finish(challenge: dict, employee: dict, response: Response) -> dict:
    deleted = await db.mfa_challenges.delete_one({"_id": challenge["_id"], "expires_at": {"$gt": now()}})
    if not deleted.deleted_count:
        raise HTTPException(401, "Desafio expirado. Entre novamente.", headers=NO_STORE)
    token = await create_session(employee["id"], employee.get("credential_version"), mfa_verified_at=now())
    response.delete_cookie(CHALLENGE_COOKIE, path="/")
    set_cookie(response, COOKIE, token, SESSION_HOURS * 3600)
    return Employee.model_validate(employee).model_dump()


@router.post("/confirm")
async def confirm(body: CodeIn, request: Request, response: Response):
    challenge, employee = await pending(request, "enroll")
    await limit(employee["id"])
    counter = totp_counter(decrypt(challenge["secret"]), body.code)
    if counter is None:
        await audit("enrollment_rejected", employee["id"])
        raise HTTPException(400, "Código inválido ou expirado.", headers=NO_STORE)
    codes = [secrets.token_hex(16) for _ in range(10)]
    version = secrets.token_hex(16)
    result = await db.employees.update_one(
        {**admin_match(employee), "mfa": {"$exists": False}},
        {"$set": {"mfa": {"secret": challenge["secret"], "last_counter": counter,
                         "recovery_hashes": [recovery_hash(code) for code in codes]},
                  "credential_version": version, "must_change_password": False}})
    if not result.modified_count:
        raise HTTPException(409, "Cadastro alterado. Entre novamente.", headers=NO_STORE)
    await db.sessions.delete_many({"employee_id": employee["id"],
                                       "credential_version": {"$ne": version}})
    await audit("enrollment_confirmed", employee["id"])
    return {"employee": await finish(challenge, {**employee, "credential_version": version}, response),
            "recovery_codes": codes}


async def invalidate_mfa(employee: dict, match: dict) -> str | None:
    version = secrets.token_hex(16)
    result = await db.employees.update_one(
        {**admin_match(employee), **match},
        {"$unset": {"mfa": ""}, "$set": {"credential_version": version}})
    if result.modified_count:
        await db.sessions.delete_many({"employee_id": employee["id"],
                                       "credential_version": {"$ne": version}})
        return version
    return None


@router.post("/challenge")
async def verify_challenge(body: ChallengeIn, request: Request, response: Response):
    challenge, employee = await pending(request, "challenge")
    await limit(employee["id"])
    if body.method == "totp":
        await verify_totp(employee, body.code)
        await audit("totp_verified", employee["id"])
        return {"employee": await finish(challenge, employee, response)}
    version = await invalidate_mfa(employee, {"mfa.recovery_hashes": recovery_hash(body.code)})
    if not version:
        await audit("recovery_rejected", employee["id"])
        raise HTTPException(400, "Código de recuperação inválido ou já utilizado.", headers=NO_STORE)
    await audit("recovery_used_sessions_revoked", employee["id"])
    employee.pop("mfa")
    return await issue_challenge({**employee, "credential_version": version}, request, response)


@router.get("/status")
async def status(request: Request, response: Response, _: dict = Depends(require())):
    _, session = await session_identity(request)
    response.headers.update(NO_STORE)
    return {"recent_until": session["mfa_verified_at"] + timedelta(minutes=RECENT_MINUTES)}


class StepUpIn(CodeIn):
    password: str = Field(max_length=128)


@router.post("/step-up")
async def step_up(body: StepUpIn, request: Request, response: Response, user: dict = Depends(require())):
    import bcrypt

    _, session = await session_identity(request)
    employee = await db.employees.find_one({**admin_match(user), "mfa": {"$exists": True}})
    if not employee:
        raise HTTPException(401, "Entre novamente.", headers=NO_STORE)
    await limit(user["id"])
    try:
        valid = bcrypt.checkpw(
            body.password.encode(), employee.get("password_hash", "").encode())
    except ValueError:
        valid = False
    if not valid:
        await audit("step_up_rejected", user["id"])
        raise HTTPException(400, "Senha ou código inválido.", headers=NO_STORE)
    await verify_totp(employee, body.code)
    at = now()
    changed = await db.sessions.update_one({"_id": session["_id"], "expires_at": {"$gt": at}},
                                           {"$set": {"mfa_verified_at": at}})
    if not changed.matched_count:
        raise HTTPException(401, "Sessão expirada.", headers=NO_STORE)
    await audit("step_up_verified", user["id"])
    response.headers.update(NO_STORE)
    return {"recent_until": at + timedelta(minutes=RECENT_MINUTES)}


@router.post("/reset")
async def reset(response: Response, user: dict = Depends(require_recent_admin)):
    if not await invalidate_mfa(user, {"mfa": {"$exists": True}}):
        raise HTTPException(409, "Autenticador alterado.", headers=NO_STORE)
    await audit("mfa_reset_sessions_revoked", user["id"])
    response.delete_cookie(COOKIE, path="/")
    response.headers.update(NO_STORE)
    return {"ok": True}
