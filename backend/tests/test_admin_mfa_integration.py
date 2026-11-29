"""Exercise administrative MFA against disposable MongoDB through the public API."""
import asyncio
import hashlib
from datetime import datetime, timedelta, timezone

import httpx
import pyotp
import pytest
from cryptography.fernet import Fernet

from lib import mfa
from lib.admin_access import recover_admin_password
from lib.auth import COOKIE, create_session, hash_pin, secure_hash_pin
from lib.db import db
from server import app

PASSWORD = "P64-Fictitious-Password!"
ORIGIN = "http://127.0.0.1"
pytestmark = pytest.mark.asyncio(loop_scope="session")


@pytest.fixture
def lab(monkeypatch):
    if not db.name.startswith("apollo_restore_test_"):
        pytest.skip("Requer MongoDB descartável.")
    monkeypatch.setenv("APOLLO_MFA_KEY", Fernet.generate_key().decode())
    monkeypatch.setenv("APOLLO_BOOTSTRAP_TOKEN", "lab" * 16)
    monkeypatch.setenv("COOKIE_SECURE", "false")


def browser():
    return httpx.AsyncClient(transport=httpx.ASGITransport(app=app), base_url=f"{ORIGIN}/api",
                             headers={"Origin": ORIGIN})


async def login(client, username):
    return await client.post("/auth/login", json={"username": username, "password": PASSWORD})


async def provision(id, **fields):
    await db.employees.insert_one({"id": id, "username": id, "name": id, "role": "admin", "active": True,
                                   "password_hash": secure_hash_pin(PASSWORD), **fields})


async def enroll(client):
    response = await client.post("/auth/mfa/enrollment")
    assert response.status_code == 200, response.text
    assert response.headers["cache-control"] == "no-store"
    secret = response.json()["secret"]
    assert response.json()["uri"].startswith("otpauth://totp/")
    assert client.cookies.get(COOKIE) is None
    assert (await client.get("/employees")).status_code == 401
    confirmed = await client.post("/auth/mfa/confirm", json={"code": pyotp.TOTP(secret).now()})
    assert confirmed.status_code == 200, confirmed.text
    return secret, confirmed.json()["recovery_codes"]


async def test_first_access_provisions_only_enrollment(lab):
    async with browser() as client:
        response = await client.post("/auth/first-access", json={"username": "first-lab", "password": PASSWORD},
                                     headers={"x-apollo-bootstrap-token": "lab" * 16})
        assert response.json() == {"mfa": "enroll"}, response.text
        secret, codes = await enroll(client)
        assert len(set(codes)) == 10
        employee = await db.employees.find_one({"username": "first-lab"})
        assert secret not in str(employee)
        assert employee["mfa"]["recovery_hashes"] == [hashlib.sha256(c.encode()).hexdigest() for c in codes]
        assert (await client.get("/employees")).status_code == 200
        exported = (await client.get("/backup")).json()["data"]["employees"]
        assert all("mfa" not in row and "password_hash" not in row for row in exported)
    await db.employees.delete_one({"username": "first-lab"})


async def test_migration_pin_expiry_replay_stepup_and_scope(lab, monkeypatch):
    admin_id = "mfa-migration-lab"
    await provision(admin_id, pin_hash=hash_pin("628148"), platform_role="superadmin")
    await db.employees.insert_one({"id": "mfa-operator-lab", "name": "Operador fictício", "role": "caixa",
                                   "active": True, "pin_hash": hash_pin("628149")})
    try:
        async with browser() as client:
            client.cookies.set(COOKIE, await create_session(admin_id), domain="127.0.0.1")
            assert (await client.get("/employees")).status_code == 401
            assert (await client.post("/auth/login", json={"pin": "628148", "employee_id": admin_id})).status_code == 401
            assert (await login(client, admin_id)).json() == {"mfa": "enroll"}
            assert (await client.get("/commercial/admin/resellers")).status_code == 401
            await db.mfa_challenges.update_one(
                {"employee_id": admin_id}, {"$set": {"expires_at": mfa.now() - timedelta(seconds=1)}})
            assert (await client.post("/auth/mfa/enrollment")).status_code == 401
            assert (await login(client, admin_id)).json() == {"mfa": "enroll"}
            secret, _ = await enroll(client)
            totp = pyotp.TOTP(secret)
            used = (await db.employees.find_one({"id": admin_id}))["mfa"]["last_counter"]
            await client.post("/auth/logout")
            assert (await login(client, admin_id)).json() == {"mfa": "challenge"}
            invalid = await client.post("/auth/mfa/challenge", json={"code": "abcdef"})
            assert invalid.status_code == 400
            replay = await client.post("/auth/mfa/challenge", json={"code": totp.generate_otp(used)})
            assert replay.status_code == 400
            expiry = await client.post("/auth/mfa/challenge", json={"code": totp.generate_otp(used - 3)})
            assert expiry.status_code == 400
            time = datetime.fromtimestamp((used + 1) * 30, timezone.utc)
            monkeypatch.setattr(mfa, "now", lambda: time)
            assert (await client.post("/auth/mfa/challenge", json={"code": totp.generate_otp(used + 1)})).status_code == 200
            await db.sessions.update_one({"employee_id": admin_id},
                                         {"$set": {"mfa_verified_at": mfa.now() - timedelta(minutes=6)}})
            sensitive = [
                ("POST", "/employees", {"name": "Nova", "role": "admin", "pin": "9876"}),
                ("PUT", "/employees/target", {"role": "admin"}),
                ("POST", "/backup/restore", {"data": {}}),
                ("POST", "/backups/server/target/restore", None),
                ("DELETE", "/backups/server/target", None),
                ("POST", "/auth/mfa/reset", None),
                ("PUT", "/settings/backup-destination", {"destination": "pc"}),
                ("POST", "/commercial/admin/resellers", {"name": "Loja", "email": "loja@example.org"}),
            ]
            for method, path, body in sensitive:
                response = await client.request(method, path, json=body)
                assert response.status_code == 428, (path, response.text)
            refreshed = await client.post("/auth/mfa/step-up",
                                          json={"password": PASSWORD, "code": totp.generate_otp(used + 2)})
            assert refreshed.status_code == 200, refreshed.text
            assert (await client.delete("/backups/server/not-found")).status_code == 404
            saved = client.cookies.get(COOKIE)
            await client.post("/auth/logout")
            client.cookies.set(COOKIE, saved, domain="127.0.0.1")
            assert (await client.get("/auth/me")).status_code == 401
            ordinary = await client.post("/auth/login", json={"pin": "628149", "employee_id": "mfa-operator-lab"})
            assert ordinary.json()["role"] == "caixa"
            assert (await client.get("/auth/me")).status_code == 200
            assert (await client.get("/employees")).status_code == 403
    finally:
        await db.employees.delete_many({"id": {"$in": [admin_id, "mfa-operator-lab"]}})


async def test_single_use_recovery_concurrency_revokes_sessions_and_emergency_enrolls(lab):
    admin_id = "mfa-recovery-lab"
    await provision(admin_id)
    try:
        async with browser() as current, browser() as first, browser() as second:
            assert (await login(current, admin_id)).json() == {"mfa": "enroll"}
            old_secret, codes = await enroll(current)
            assert (await login(first, admin_id)).json() == {"mfa": "challenge"}
            assert (await login(second, admin_id)).json() == {"mfa": "challenge"}
            data = {"method": "recovery", "code": codes[0]}
            attempts = await asyncio.gather(first.post("/auth/mfa/challenge", json=data),
                                            second.post("/auth/mfa/challenge", json=data))
            assert sorted(response.status_code == 200 for response in attempts) == [False, True]
            winner = first if attempts[0].status_code == 200 else second
            assert (await current.get("/auth/me")).status_code == 401
            assert (await winner.get("/employees")).status_code == 401
            secret, _ = await enroll(winner)
            assert secret != old_secret
            assert (await login(second if winner is first else first, admin_id)).json() == {"mfa": "challenge"}
            replay = await (second if winner is first else first).post("/auth/mfa/challenge", json=data)
            assert replay.status_code == 400
            employee = await db.employees.find_one({"id": admin_id})
            await recover_admin_password(db, employee, admin_id, PASSWORD, reset_mfa=True)
            assert (await winner.get("/auth/me")).status_code == 401
            assert (await login(winner, admin_id)).json() == {"mfa": "enroll"}
            newest, _ = await enroll(winner)
            assert newest not in (secret, old_secret)
            assert (await winner.get("/employees")).status_code == 200
            audit = await db.mfa_audit.find({"employee_id": admin_id}).to_list(100)
            assert {"recovery_used_sessions_revoked", "enrollment_confirmed"} <= {row["action"] for row in audit}
            assert not any(value in str(audit) for value in (PASSWORD, *codes, secret, newest))
    finally:
        await db.employees.delete_one({"id": admin_id})


async def test_mfa_rate_limit_spans_challenges(lab):
    admin_id = "mfa-limit-lab"
    await provision(admin_id)
    try:
        async with browser() as client:
            for _ in range(2):
                assert (await login(client, admin_id)).json() == {"mfa": "enroll"}
                for _ in range(4):
                    assert (await client.post("/auth/mfa/confirm", json={"code": "abcdef"})).status_code == 400
            assert (await client.post("/auth/mfa/confirm", json={"code": "abcdef"})).status_code == 429
            assert (await client.get("/auth/me")).status_code == 401
    finally:
        await db.employees.delete_one({"id": admin_id})
