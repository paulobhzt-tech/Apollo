"""PIN-based session auth. Sessions live in db.sessions; the token rides an httpOnly cookie."""
import hashlib
import hmac
import bcrypt
import os
import secrets
from datetime import datetime, timedelta, timezone

from fastapi import Depends, HTTPException, Request

from lib.db import db
from lib.mfa import NO_STORE, RECENT_MINUTES
from lib.work_access import enforce_work_access
from lib.smart_devices import guard_device

COOKIE = "pdv_session"
def configured_session_hours() -> int:
    try:
        hours = int(os.environ.get("APOLLO_SESSION_HOURS", "168"))
    except ValueError:
        raise RuntimeError("APOLLO_SESSION_HOURS deve ser um número inteiro de horas.") from None
    if not 1 <= hours <= 720:
        raise RuntimeError("APOLLO_SESSION_HOURS deve estar entre 1 e 720.")
    return hours


SESSION_HOURS = configured_session_hours()


def hash_pin(pin: str) -> str:
    salt = os.environ.get("PIN_SALT", "chefcontrol-pdv")
    return hashlib.sha256(f"{salt}:{pin}".encode()).hexdigest()


def secure_hash_pin(pin: str) -> str:
    return bcrypt.hashpw(pin.encode(), bcrypt.gensalt(rounds=12)).decode()


def verify_pin(pin: str, stored: str | None) -> bool:
    if not isinstance(stored, str) or not stored:
        return False
    if stored.startswith(("$2a$", "$2b$", "$2y$")):
        try:
            return bcrypt.checkpw(pin.encode(), stored.encode())
        except ValueError:
            return False
    return hmac.compare_digest(hash_pin(pin), stored)


async def create_session(employee_id: str, credential_version: str | None = None, *,
                         mfa_verified_at: datetime | None = None) -> str:
    token = secrets.token_urlsafe(32)
    digest = hashlib.sha256(token.encode()).hexdigest()
    await db.sessions.insert_one({
        "token": digest,
        "token_hash": digest,
        "employee_id": employee_id,
        "credential_version": credential_version,
        "mfa_verified_at": mfa_verified_at,
        "expires_at": datetime.now(timezone.utc) + timedelta(hours=SESSION_HOURS),
    })
    return token


async def session_identity(request: Request) -> tuple[dict, dict]:
    token = request.cookies.get(COOKIE)
    if not token:
        raise HTTPException(401, "Não autenticado")
    digest = hashlib.sha256(token.encode()).hexdigest()
    s = await db.sessions.find_one({"$or": [{"token_hash": digest}, {"token": token, "token_hash": {"$exists": False}}]})
    if not s or s["expires_at"] <= datetime.now(timezone.utc):
        raise HTTPException(401, "Sessão expirada")
    query = {"id": s["employee_id"]}
    if s.get("mfa_verified_at"):
        query["$or"] = [{"role": {"$ne": "admin"}}, {"mfa.secret": {"$type": "string"}}]
    emp = await db.employees.find_one(
        query, {"_id": 0, "pin_hash": 0, "password_hash": 0, "mfa": 0, "admin_access_audit": 0, "access_recovery": 0, "access_recovery_audit": 0})
    if not emp:
        raise HTTPException(401, "Funcionário inativo")
    await enforce_work_access(emp)
    if emp.get("recovery_required"):
        raise HTTPException(401, "Troca de credencial obrigatória")
    if emp.get("credential_version") != s.get("credential_version"):
        raise HTTPException(401, "Sessão expirada")
    if emp["role"] == "admin" and not s.get("mfa_verified_at"):
        raise HTTPException(401, "Entre novamente para confirmar o autenticador")
    if emp.get("must_change_password") and request.url.path not in ("/auth/first-password", "/api/auth/first-password", "/auth/logout", "/api/auth/logout"):
        raise HTTPException(403, "É obrigatório alterar a senha inicial antes de usar o PDV")
    return emp, s


async def authenticated_identity(request: Request) -> tuple[dict, datetime]:
    employee, session = await session_identity(request)
    await guard_device(request, employee, session)
    return employee, session["expires_at"]


async def current_user(request: Request) -> dict:
    user, session = await session_identity(request)
    await guard_device(request, user, session)
    return user


def require(*roles: str):
    """Admin always passes; otherwise the user's role must be listed."""
    async def dep(user: dict = Depends(current_user)) -> dict:
        if user["role"] != "admin" and user["role"] not in roles:
            raise HTTPException(403, "Seu perfil não tem permissão para esta ação")
        return user
    return dep


async def check_recent_admin(request: Request, user: dict) -> dict:
    employee, session = await session_identity(request)
    verified = session.get("mfa_verified_at")
    if employee["id"] != user["id"] or employee["role"] != "admin" or not verified or (
        datetime.now(timezone.utc) - verified >= timedelta(minutes=RECENT_MINUTES)
    ):
        raise HTTPException(428, "Confirme a autenticação em Configurações → Segurança da Informação.",
                            headers=NO_STORE)
    return user


async def require_recent_admin(request: Request, user: dict = Depends(require())) -> dict:
    return await check_recent_admin(request, user)


async def require_platform_admin(user: dict = Depends(current_user)) -> dict:
    """Fail closed: restaurant admins cannot manage global SaaS accounts."""
    if user.get("role") != "admin" or user.get("platform_role") != "superadmin":
        raise HTTPException(403, "Acesso restrito à administração da plataforma")
    return user


async def require_recent_platform_admin(
    request: Request, user: dict = Depends(require_platform_admin)
) -> dict:
    return await check_recent_admin(request, user)


async def cancel_authorizer(user: dict, manager_pin: str | None) -> str:
    """Name of who authorised a cancel/refund: the user, or an authorised operator who typed their PIN."""
    if user["role"] == "admin" or user.get("can_cancel"):
        return user["name"]
    if manager_pin:
        m = await find_employee_by_pin(manager_pin)
        if m and m["role"] != "admin" and m.get("can_cancel") and not m.get("recovery_required"):
            await enforce_work_access(m)
            return m["name"]
        raise HTTPException(403, "PIN de operador inválido ou sem autorização")
    raise HTTPException(403, "Sem autorização para cancelar ou estornar. Informe o PIN de um operador autorizado.")


async def require_cancel(user: dict = Depends(current_user)) -> dict:
    """Cancel/refund is allowed only for admin or employees the admin authorised (can_cancel)."""
    if user["role"] != "admin" and not user.get("can_cancel"):
        raise HTTPException(403, "Sem autorização para cancelar ou estornar. Solicite ao administrador.")
    return user


async def find_employee_by_pin(pin: str, active_only: bool = True, *, employee_id: str | None = None) -> dict | None:
    query = {"active": True} if active_only else {}
    if employee_id is not None:
        query["id"] = employee_id
    legacy = await db.employees.find_one({**query, "pin_hash": hash_pin(pin)}, {"_id": 0})
    if legacy:
        new_hash = secure_hash_pin(pin)
        identity = {**query, "id": legacy["id"]}
        upgraded = await db.employees.update_one(
            {**identity, "pin_hash": legacy["pin_hash"]}, {"$set": {"pin_hash": new_hash}},
        )
        if upgraded.matched_count:
            return {**legacy, "pin_hash": new_hash}
        # Another login can upgrade this PIN, or an administrator can replace it.
        current = await db.employees.find_one(identity, {"_id": 0})
        return current if current and verify_pin(pin, current.get("pin_hash")) else None
    async for emp in db.employees.find(query, {"_id": 0}):
        if verify_pin(pin, emp.get("pin_hash", "")):
            return emp
    return None


async def pin_in_use(pin: str, exclude_id: str | None = None) -> bool:
    legacy = await db.employees.find_one({"pin_hash": hash_pin(pin)}, {"id": 1})
    if legacy and legacy.get("id") != exclude_id:
        return True
    async for emp in db.employees.find({}, {"id": 1, "pin_hash": 1}):
        if emp.get("id") != exclude_id and verify_pin(pin, emp.get("pin_hash", "")):
            return True
    return False


async def revoke_session(token: str | None) -> None:
    if token:
        await db.sessions.delete_many({"$or": [
            {"token_hash": hashlib.sha256(token.encode()).hexdigest()},
            {"token": token, "token_hash": {"$exists": False}},
        ]})


LOGIN_LIMIT = 5
LOGIN_WINDOW = 900


def login_key(request: Request) -> str:
    address = request.client.host if request.client else "unknown"
    bucket = int(datetime.now(timezone.utc).timestamp()) // LOGIN_WINDOW
    return f"{address}:{bucket}"


async def check_login_limit(request: Request) -> None:
    record = await db.login_attempts.find_one({"_id": login_key(request)})
    if record and record.get("attempts", 0) >= LOGIN_LIMIT:
        raise HTTPException(429, "Muitas tentativas de acesso. Tente novamente mais tarde.")


async def failed_login(request: Request) -> None:
    await db.login_attempts.update_one(
        {"_id": login_key(request)},
        {"$inc": {"attempts": 1}, "$setOnInsert": {
            "expires_at": datetime.now(timezone.utc) + timedelta(minutes=30)
        }}, upsert=True,
    )


async def successful_login(request: Request) -> None:
    await db.login_attempts.delete_one({"_id": login_key(request)})
