"""Administrative TOTP state and atomic factor consumption for MongoDB."""
import hashlib
import hmac
import os
import re
from datetime import datetime, timedelta, timezone

import pyotp
from cryptography.fernet import Fernet, InvalidToken
from fastapi import HTTPException
from pymongo import ReturnDocument
from pymongo.errors import DuplicateKeyError

from lib.db import db

CHALLENGE_MINUTES = 5
RECENT_MINUTES = 5
NO_STORE = {"Cache-Control": "no-store"}


def now() -> datetime:
    return datetime.now(timezone.utc)


def cipher() -> Fernet:
    try:
        return Fernet(os.environ.get("APOLLO_MFA_KEY", "").encode())
    except ValueError:
        raise HTTPException(503, "Chave de MFA indisponível", headers=NO_STORE) from None


def decrypt(value: str) -> str:
    try:
        return cipher().decrypt(value.encode()).decode()
    except InvalidToken:
        raise HTTPException(503, "Chave de MFA incompatível", headers=NO_STORE) from None


def recovery_hash(code: str) -> str:
    return hashlib.sha256(code.strip().lower().encode()).hexdigest()


def admin_match(employee: dict) -> dict:
    return {"id": employee["id"], "role": "admin", "active": True,
            "credential_version": employee.get("credential_version")}


def totp_counter(secret: str, code: str) -> int | None:
    if not re.fullmatch(r"[0-9]{6}", code):
        return None
    totp = pyotp.TOTP(secret)
    counter = int(now().timestamp()) // totp.interval
    for candidate in (counter, counter - 1, counter + 1):
        if hmac.compare_digest(totp.generate_otp(candidate), code):
            return candidate
    return None


async def audit(action: str, employee_id: str) -> None:
    await db.mfa_audit.insert_one({"action": action, "employee_id": employee_id, "at": now()})


async def limit(employee_id: str) -> None:
    timestamp = now()
    key = f"mfa:{employee_id}:{int(timestamp.timestamp()) // 300}"
    update = {"$inc": {"attempts": 1},
              "$setOnInsert": {"expires_at": timestamp + timedelta(minutes=10)}}
    try:
        result = await db.login_attempts.find_one_and_update(
            {"_id": key}, update, upsert=True, return_document=ReturnDocument.AFTER)
    except DuplicateKeyError:
        result = await db.login_attempts.find_one_and_update(
            {"_id": key}, update, return_document=ReturnDocument.AFTER)
    if result["attempts"] > 8:
        raise HTTPException(429, "Muitas tentativas de MFA. Aguarde alguns minutos.", headers=NO_STORE)


async def verify_totp(employee: dict, code: str) -> None:
    encrypted = employee["mfa"]["secret"]
    counter = totp_counter(decrypt(encrypted), code)
    if counter is not None:
        result = await db.employees.update_one(
            {**admin_match(employee), "mfa.secret": encrypted, "mfa.last_counter": {"$lt": counter}},
            {"$set": {"mfa.last_counter": counter}})
        if result.modified_count:
            return
    await audit("totp_rejected", employee["id"])
    raise HTTPException(400, "Código inválido, expirado ou já utilizado.", headers=NO_STORE)
