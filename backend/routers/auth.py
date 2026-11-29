import asyncio
import os
import bcrypt
import hmac
import hashlib
import secrets
from datetime import datetime, timedelta, timezone
from pydantic import BaseModel, Field
from pymongo.errors import PyMongoError
from fastapi import APIRouter, Depends, HTTPException, Response, Request

from lib.auth import (COOKIE, SESSION_HOURS, create_session, current_user, secure_hash_pin, require,
                      find_employee_by_pin, pin_in_use, revoke_session,
                      check_login_limit, failed_login, successful_login, require_recent_admin)
from lib.admin_access import admin_password_hash, provision_first_admin
from lib.db import db
from lib.mfa import cipher
from lib.work_access import enforce_work_access
from routers.access_recovery import discard_exchange
from routers.mfa import CHALLENGE_COOKIE, challenge_id, issue_challenge
from models.schemas import Employee, EmployeeIn, EmployeeUpdate, LoginIn, OkOut, Profile

router = APIRouter()


DIRECTORY_COOKIE = "pdv_operator_directory"
DIRECTORY_DAYS = 30


def directory_key(request: Request) -> str | None:
    token = request.cookies.get(DIRECTORY_COOKIE)
    return hashlib.sha256(token.encode()).hexdigest() if token else None


async def directory_allowed(request: Request) -> bool:
    key = directory_key(request)
    return bool(key and await db.operator_terminals.find_one({
        "_id": key, "expires_at": {"$gt": datetime.now(timezone.utc)},
    }))


@router.get("/auth/operator-terminal")
async def operator_terminal(request: Request, response: Response):
    response.headers["Cache-Control"] = "no-store"
    return {"authorized": await directory_allowed(request)}


class OperatorTerminalIn(BaseModel):
    authorized: bool


@router.put("/auth/operator-terminal")
async def set_operator_terminal(body: OperatorTerminalIn, request: Request, response: Response,
                                admin: dict = Depends(require_recent_admin)):
    key = directory_key(request)
    if key:
        await db.operator_terminals.delete_one({"_id": key})
    if body.authorized:
        token = secrets.token_urlsafe(32)
        await db.operator_terminals.insert_one({
            "_id": hashlib.sha256(token.encode()).hexdigest(),
            "authorized_by": admin["id"],
            "expires_at": datetime.now(timezone.utc) + timedelta(days=DIRECTORY_DAYS),
        })
        response.set_cookie(DIRECTORY_COOKIE, token, httponly=True,
            secure=os.environ.get("COOKIE_SECURE", "true").lower() != "false",
            samesite="strict", max_age=DIRECTORY_DAYS * 86400, path="/")
    else:
        response.delete_cookie(DIRECTORY_COOKIE, path="/")
    response.headers["Cache-Control"] = "no-store"
    return {"authorized": body.authorized}


@router.get("/auth/profiles", response_model=list[Profile])
async def profiles(request: Request, response: Response):
    response.headers["Cache-Control"] = "no-store"
    if not await directory_allowed(request):
        # Existing Windows installers use this endpoint as a database readiness probe.
        # An unauthorized terminal receives only an empty list after the readiness check.
        try:
            await asyncio.wait_for(db.employees.find_one({}, {"_id": 1}), timeout=3)
        except (TimeoutError, PyMongoError) as error:
            raise HTTPException(503, "Serviço de login indisponível", headers={"Cache-Control": "no-store"}) from error
        return []
    operators = await db.employees.find(
        {"active": True}, {"_id": 0, "id": 1, "name": 1, "role": 1, "pin_hash": 1, "username": 1},
    ).sort("name", 1).to_list(200)
    return [{**{key: operator[key] for key in ("id", "name", "role")},
             "username": operator.get("username"),
             "pin_enabled": operator["role"] != "admin" and bool(operator.get("pin_hash"))} for operator in operators]


class FirstAccessIn(BaseModel):
    username: str
    password: str = Field(min_length=12, max_length=128)


@router.post("/auth/first-access")
async def first_access(body: FirstAccessIn, response: Response, request: Request):
    """One-time local-only bootstrap. Never expose predictable credentials publicly."""
    if request.client is None or request.client.host not in ("127.0.0.1", "::1"):
        raise HTTPException(403, "Primeiro acesso permitido apenas no computador servidor")
    # Bootstrap is disabled unless an operator explicitly sets a one-time secret.
    # Never accept hard-coded/default credentials, even on localhost.
    expected = os.environ.get("APOLLO_BOOTSTRAP_TOKEN", "")
    supplied = request.headers.get("x-apollo-bootstrap-token", "")
    if len(expected) < 32 or not supplied or not hmac.compare_digest(expected.encode(), supplied.encode()):
        raise HTTPException(403, "Configuração inicial não autorizada")
    cipher()
    try:
        emp = await provision_first_admin(db, "Administrador", body.username, body.password)
    except ValueError as error:
        raise HTTPException(409, str(error)) from error
    return await issue_challenge(emp, request, response)


class FirstPasswordChangeIn(BaseModel):
    password: str = Field(min_length=12, max_length=128)


@router.post("/auth/first-password", response_model=OkOut)
async def first_password(body: FirstPasswordChangeIn, user: dict = Depends(current_user)):
    if not user.get("must_change_password"):
        raise HTTPException(409, "Troca inicial de senha não necessária")
    if body.password.lower() in ("admin", "admin123", "123456789012"):
        raise HTTPException(400, "Escolha uma senha diferente da inicial")
    await db.employees.update_one({"id": user["id"], "must_change_password": True},
        {"$set": {"password_hash": secure_hash_pin(body.password),
                  "must_change_password": False}})
    return OkOut(message="Senha inicial alterada")


@router.post("/auth/login")
async def login(body: LoginIn, response: Response, request: Request):
    await check_login_limit(request)
    emp = None
    if body.username and body.password:
        candidate = await db.employees.find_one({"username": body.username.strip().lower(), "active": True}, {"_id": 0})
        if candidate and candidate.get("password_hash"):
            try:
                if bcrypt.checkpw(body.password.encode(), candidate["password_hash"].encode()):
                    emp = candidate
            except ValueError:
                pass
    elif body.pin:
        emp = (await find_employee_by_pin(body.pin, employee_id=body.employee_id)
               if body.employee_id else await find_employee_by_pin(body.pin))
    if not emp or (emp["role"] == "admin" and not (body.username and body.password)):
        await failed_login(request)
        raise HTTPException(401, "Credenciais inválidas")
    await enforce_work_access(emp)
    if emp.get("recovery_required"):
        raise HTTPException(403, "Conclua a troca obrigatória da credencial.")
    if emp.get("must_change_password"):
        raise HTTPException(403, "Troque a senha inicial no computador servidor antes de entrar")
    await successful_login(request)
    await discard_exchange(request, response)
    if emp["role"] == "admin":
        return await issue_challenge(emp, request, response)
    if CHALLENGE_COOKIE in request.cookies:
        await db.mfa_challenges.delete_one({"_id": challenge_id(request)})
    response.delete_cookie(CHALLENGE_COOKIE, path="/")
    response.headers["Cache-Control"] = "no-store"
    await revoke_session(request.cookies.get(COOKIE))
    token = await create_session(emp["id"], emp.get("credential_version"))
    response.set_cookie(COOKIE, token, httponly=True, secure=os.environ.get("COOKIE_SECURE", "true").lower() != "false", samesite="lax", max_age=SESSION_HOURS * 3600, path="/")
    return Employee.model_validate(emp).model_dump()


@router.post("/auth/logout", response_model=OkOut)
async def logout(response: Response, request: Request):
    await discard_exchange(request, response)
    await revoke_session(request.cookies.get(COOKIE))
    if CHALLENGE_COOKIE in request.cookies:
        await db.mfa_challenges.delete_one({"_id": challenge_id(request)})
    response.delete_cookie(CHALLENGE_COOKIE, path="/")
    response.delete_cookie(COOKIE, path="/")
    return OkOut()


@router.get("/auth/me", response_model=Employee)
async def me(user: dict = Depends(current_user)):
    return user


# ---------- employees (admin) ----------
async def audit_employee_change(action: str, actor: dict, employee_id: str, fields: list[str] | None = None) -> None:
    """Audit metadata only; never record PINs, passwords or their hashes."""
    safe_fields = sorted(set(fields or []) - {"pin", "password", "pin_hash", "password_hash"})
    await db.employee_audit.insert_one({
        "at": datetime.now(timezone.utc),
        "action": action,
        "actor_id": actor.get("id", ""),
        "employee_id": employee_id,
        "fields": safe_fields,
        "result": "applied",
    })


@router.get("/employees/audit")
async def employee_audit_log(_: dict = Depends(require())):
    return await db.employee_audit.find({}, {"_id": 0}).sort("at", -1).to_list(200)



async def _pin_free(pin: str, exclude_id: str | None = None) -> None:
    if await pin_in_use(pin, exclude_id):
        raise HTTPException(400, "Este PIN já está em uso por outro funcionário")


@router.get("/employees", response_model=list[Employee])
async def list_employees(_: dict = Depends(require())):
    return await db.employees.find({}, {"_id": 0, "pin_hash": 0, "password_hash": 0, "mfa": 0}).sort("name", 1).to_list(500)


@router.post("/employees", response_model=Employee)
async def create_employee(body: EmployeeIn, actor: dict = Depends(require_recent_admin)):
    if body.role != "admin" and not body.pin:
        raise HTTPException(400, "Informe o PIN do operador.")
    data = body.model_dump()
    pin = data.pop("pin")
    if body.role == "admin":
        pin = None
    if pin:
        await _pin_free(pin)
    username = (data.pop("username", None) or "").strip().lower()
    password = data.pop("password", None)
    if body.role == "admin" and not (username and password):
        raise HTTPException(400, "Administradores precisam de usuário e senha.")
    if username:
        if await db.employees.find_one({"username": username}):
            raise HTTPException(400, "Usuário já cadastrado")
    elif password:
        raise HTTPException(400, "Informe o nome de usuário")
    emp = Employee(**data).model_dump()
    credentials = {"username": username} if username else {}
    if username and password:
        try:
            password_hash = admin_password_hash(password) if body.role == "admin" else secure_hash_pin(password)
        except ValueError as error:
            raise HTTPException(400, str(error)) from error
        credentials["password_hash"] = password_hash
    if pin:
        credentials["pin_hash"] = secure_hash_pin(pin)
    await db.employees.insert_one({**emp, **credentials})
    await audit_employee_change("created", actor, emp["id"], list(data.keys()))
    return emp


@router.put("/employees/{id}", response_model=Employee)
async def update_employee(id: str, body: EmployeeUpdate, user: dict = Depends(require_recent_admin)):
    data = body.model_dump(exclude_none=True)
    if "work_access" in body.model_fields_set:
        data["work_access"] = body.work_access.model_dump() if body.work_access else None
    username = data.pop("username", None)
    password = data.pop("password", None)
    if username is not None:
        username = username.strip().lower()
        if not username:
            raise HTTPException(400, "O nome de usuário não pode ficar vazio")
        if await db.employees.find_one({"username": username, "id": {"$ne": id}}):
            raise HTTPException(400, "Usuário já cadastrado")
        data["username"] = username
    existing = await db.employees.find_one({"id": id}, {"username": 1, "password_hash": 1, "role": 1,
                                                          "credential_version": 1, "platform_role": 1, "work_access": 1, "active": 1})
    if not existing:
        raise HTTPException(404, "Funcionário não encontrado")
    role = data.get("role", existing["role"])
    if role == "admin" and not ((username or existing.get("username")) and (password or existing.get("password_hash"))):
        raise HTTPException(400, "Administradores precisam de usuário e senha.")
    if existing.get("platform_role") == "superadmin" and user.get("platform_role") != "superadmin":
        raise HTTPException(403, "Acesso restrito à administração da plataforma")
    if password:
        if not (username or existing.get("username")):
            raise HTTPException(400, "Informe o nome de usuário antes de definir senha")
        try:
            data["password_hash"] = admin_password_hash(password) if role == "admin" else secure_hash_pin(password)
        except ValueError as error:
            raise HTTPException(400, str(error)) from error
    if "pin" in data:
        pin = data.pop("pin")
        await _pin_free(pin, id)
        data["pin_hash"] = secure_hash_pin(pin)
    if id == user["id"] and (data.get("active") is False or data.get("role", "admin") != "admin"):
        raise HTTPException(400, "Você não pode desativar ou rebaixar seu próprio usuário")
    if id == user["id"] and "work_access" in data:
        raise HTTPException(400, "Outro administrador precisa autorizar alterações na sua vigência e nas suas jornadas.")
    security_fields = {"pin_hash", "password_hash", "username", "role", "active", "can_cancel", "work_access"}
    security_change = any(field in data for field in security_fields)
    if security_change:
        data["credential_version"] = secrets.token_hex(16)
    update = {"$set": data}
    unset = {}
    if security_change:
        unset["access_recovery"] = ""
    if "password_hash" in data or "pin_hash" in data:
        unset["recovery_required"] = ""
    if role != existing["role"]:
        unset["mfa"] = ""
    if unset:
        update["$unset"] = unset
    action = "updated"
    if data.get("active") is False:
        action = "access_revoked"
    elif ("work_access" in data and data["work_access"] != existing.get("work_access")
          or data.get("active") is True and existing.get("active") is False):
        action = "access_renewed"
    if action != "updated":
        update["$push"] = {"access_recovery_audit": {
            "action": action, "actor_id": user["id"], "at": datetime.now(timezone.utc), "result": "applied"}}
    res = await db.employees.find_one_and_update(
        {"id": id, "credential_version": existing.get("credential_version")}, update,
        projection={"_id": 0, "pin_hash": 0, "password_hash": 0, "mfa": 0}, return_document=True)
    if not res:
        raise HTTPException(409, "O funcionário foi alterado. Atualize e tente novamente.")
    if security_change:
        await db.sessions.delete_many({"employee_id": id, "credential_version": existing.get("credential_version")})
    await audit_employee_change(action, user, id, list(data.keys()))
    return res


@router.delete("/employees/{id}", response_model=OkOut)
async def delete_employee(id: str, user: dict = Depends(require_recent_admin)):
    if id == user["id"]:
        raise HTTPException(400, "Você não pode excluir seu próprio usuário")
    query = {"id": id}
    if user.get("platform_role") != "superadmin":
        query["platform_role"] = {"$ne": "superadmin"}
    previous = await db.employees.find_one_and_update(query, {
        "$set": {"active": False, "credential_version": secrets.token_hex(16)},
        "$unset": {"access_recovery": ""},
        "$push": {"access_recovery_audit": {"action": "access_revoked", "actor_id": user["id"],
                                           "at": datetime.now(timezone.utc), "result": "applied"}},
    })
    if not previous:
        raise HTTPException(404, "Funcionário não encontrado")
    await db.sessions.delete_many({"employee_id": id, "credential_version": previous.get("credential_version")})
    await audit_employee_change("access_revoked", user, id)
    return OkOut()


def worked_minutes(start: datetime, end: datetime) -> int:
    """Whole elapsed minutes in UTC; reject invalid or reversed intervals."""
    if start.tzinfo is None or end.tzinfo is None or end < start:
        raise ValueError("Intervalo de ponto inválido")
    return int((end - start).total_seconds() // 60)


@router.get("/employees/time-clock/me")
async def my_time_clock(user: dict = Depends(current_user)):
    emp = await db.employees.find_one({"id": user["id"]}, {"_id": 0, "clock_in_at": 1})
    return {"clocked_in": bool(emp and emp.get("clock_in_at")), "clock_in_at": emp.get("clock_in_at") if emp else None}


@router.post("/employees/time-clock/in")
async def clock_in(user: dict = Depends(current_user)):
    timestamp = datetime.now(timezone.utc)
    res = await db.employees.update_one(
        {"id": user["id"], "active": True, "clock_in_at": {"$exists": False}},
        {"$set": {"clock_in_at": timestamp}})
    if not res.modified_count:
        raise HTTPException(409, "Ponto já aberto ou funcionário inativo")
    return {"clocked_in": True, "clock_in_at": timestamp}


@router.post("/employees/time-clock/out")
async def clock_out(user: dict = Depends(current_user)):
    from pymongo import ReturnDocument
    emp = await db.employees.find_one_and_update(
        {"id": user["id"], "clock_in_at": {"$exists": True}},
        {"$unset": {"clock_in_at": ""}},
        projection={"_id": 0, "id": 1, "name": 1, "clock_in_at": 1},
        return_document=ReturnDocument.BEFORE)
    if not emp:
        raise HTTPException(409, "Nenhum ponto aberto")
    timestamp = datetime.now(timezone.utc)
    minutes = worked_minutes(emp["clock_in_at"], timestamp)
    record = {"employee_id": user["id"], "employee_name": emp["name"],
              "clock_in_at": emp["clock_in_at"], "clock_out_at": timestamp, "minutes": minutes}
    await db.employee_time_entries.insert_one(dict(record))
    return {"clocked_in": False, "entry": record}


@router.get("/employees/time-clock/report")
async def time_clock_report(start: str, end: str, _: dict = Depends(require())):
    from datetime import date
    try:
        first, last = date.fromisoformat(start), date.fromisoformat(end)
    except ValueError:
        raise HTTPException(400, "Datas inválidas")
    if first > last or (last - first).days > 366:
        raise HTTPException(400, "Período inválido ou superior a 366 dias")
    from lib.orders import day_bounds
    begin, _ = day_bounds(start)
    _, finish = day_bounds(end)
    entries = await db.employee_time_entries.find(
        {"clock_out_at": {"$gte": begin, "$lt": finish}}, {"_id": 0}).sort("clock_out_at", -1).to_list(10000)
    totals = {}
    for entry in entries:
        key = entry["employee_id"]
        row = totals.setdefault(key, {"employee_id": key, "employee_name": entry["employee_name"], "minutes": 0, "shifts": 0})
        row["minutes"] += entry["minutes"]
        row["shifts"] += 1
    return {"entries": entries, "totals": sorted(totals.values(), key=lambda x: x["employee_name"]),
            "note": "Registro operacional de turnos completos; não calcula horas extras, intervalos ou folha de pagamento."}


@router.get("/auth/sync-context")
async def authenticated_sync_context(user: dict = Depends(current_user)):
    from lib.sync_identity import sync_context
    return await sync_context(user)
