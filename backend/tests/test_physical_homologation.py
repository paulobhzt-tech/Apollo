"""API regression coverage for manual physical acceptance."""
import os
from types import SimpleNamespace
from unittest.mock import AsyncMock, MagicMock
from uuid import uuid4

from fastapi import FastAPI
from fastapi.testclient import TestClient
from pymongo.errors import DuplicateKeyError
import pytest

os.environ.setdefault("MONGO_URL", "mongodb://127.0.0.1:27017")
os.environ.setdefault("DB_NAME", "apollo_test_physical")

from lib.auth import current_user
from routers import physical_homologation as homologation

SHA = "a" * 40
ADMIN = {"id": "operator-1", "name": "Operador fictício", "role": "admin"}
ENTRY = {"sha": SHA, "scenario": "epson", "equipment": "Epson de teste",
         "operating_system": "Windows 11", "equipment_version": "Driver fictício 1.0", "observed": "Corte executado",
         "evidence": "evidência-fictícia.png", "status": "approved"}


@pytest.fixture
def laboratory(monkeypatch):
    collection = MagicMock()
    records = {}

    async def insert_one(record):
        key = record["_id"]
        if key in records:
            raise DuplicateKeyError("duplicate test key")
        records[key] = record

    async def find_one(query):
        return records.get(query["_id"])

    async def report_rows(_):
        return [{key: value for key, value in record.items() if key != "_id"}
                for record in records.values() if record["sha"] == os.environ["APOLLO_HOMOLOGATION_SHA"]]

    collection.insert_one = AsyncMock(side_effect=insert_one)
    collection.find_one = AsyncMock(side_effect=find_one)
    collection.find.return_value.sort.return_value.to_list = AsyncMock(side_effect=report_rows)
    database = SimpleNamespace(name="apollo_test_physical", physical_homologation=collection)
    monkeypatch.setattr(homologation, "db", database)
    monkeypatch.setenv("APOLLO_DEMO_MODE", "true")
    monkeypatch.setenv("APOLLO_HOMOLOGATION_SHA", SHA)
    app = FastAPI()
    app.include_router(homologation.router)
    app.dependency_overrides[current_user] = lambda: ADMIN
    with TestClient(app, base_url="http://localhost/physical-homologation/") as client:
        yield app, client, database


def test_admin_can_record_and_repeat_without_rewriting_the_original(laboratory, monkeypatch):
    _, client, _ = laboratory
    report = client.get("")
    assert report.status_code == 200
    assert [scenario["id"] for scenario in report.json()["scenarios"]] == [
        "windows", "login-pin", "cash", "tables", "counter", "android", "iphone", "kds",
        "bar", "epson", "cut", "copies", "division", "mixed", "pix", "refund", "stock",
        "offline", "sync", "backup", "recovery",
    ]
    assert report.json()["attempts"] == []

    body = dict(ENTRY, id=str(uuid4()))
    first = client.post("", json=body)
    assert first.status_code == 201
    assert first.json()["sha"] == SHA
    assert first.json()["operator_id"] == ADMIN["id"]
    assert first.json()["equipment_version"] == ENTRY["equipment_version"]
    assert first.json()["operating_system"] == ENTRY["operating_system"]
    assert first.json()["expected"] == homologation.SCENARIOS["epson"][2]
    assert client.post("", json=body).json() == first.json()
    assert client.post("", json=dict(body, status="repeat")).status_code == 409
    assert client.post("", json=dict(body, id=str(uuid4()), status="repeat")).status_code == 201
    assert [attempt["status"] for attempt in client.get("").json()["attempts"]] == ["approved", "repeat"]

    monkeypatch.setenv("APOLLO_HOMOLOGATION_SHA", "b" * 40)
    assert client.get("").json()["attempts"] == []
    assert client.post("", json=dict(body, id=str(uuid4()))).status_code == 409


def test_non_lab_rejected_before_writing_and_non_admin_cannot_open(laboratory):
    app, client, database = laboratory
    database.name = "apollo"
    assert client.get("availability").json() == {"enabled": False}
    assert client.post("", json=dict(ENTRY, id=str(uuid4()))).status_code == 404
    database.physical_homologation.insert_one.assert_not_awaited()
    app.dependency_overrides[current_user] = lambda: {**ADMIN, "role": "caixa"}
    assert client.get("").status_code == 403
    assert client.post("", json=dict(ENTRY, id=str(uuid4()))).status_code == 403


def test_explicit_outcome_and_known_scenario_are_required(laboratory):
    _, client, database = laboratory
    identifier = str(uuid4())
    no_outcome = {key: value for key, value in ENTRY.items() if key != "status"}
    assert client.post("", json=dict(no_outcome, id=identifier)).status_code == 422
    assert client.post("", json=dict(ENTRY, id=identifier, scenario="unknown")).status_code == 422
    database.physical_homologation.insert_one.assert_not_awaited()


def test_requires_equipment_details_and_preserves_legacy(laboratory):
    _, client, database = laboratory
    identifier = str(uuid4())
    no_version = {key: value for key, value in ENTRY.items() if key != "equipment_version"}
    assert client.post("", json=dict(no_version, id=identifier)).status_code == 422
    legacy = {key: value for key, value in ENTRY.items() if key != "operating_system"}
    assert client.post("", json=dict(legacy, id=identifier)).status_code == 422
    assert client.post("", json=dict(legacy, id=identifier, operating_system="  ")).status_code == 422
    database.physical_homologation.insert_one.assert_not_awaited()

    row = dict(legacy, id=identifier, scenario="vps", operator_id=ADMIN["id"],
               operator=ADMIN["name"], recorded_at="2026-12-02T18:00:00+00:00")
    database.physical_homologation.find.return_value.sort.return_value.to_list.side_effect = None
    database.physical_homologation.find.return_value.sort.return_value.to_list.return_value = [row]
    report = client.get("").json()
    assert report["attempts"] == [row]
    assert [scenario["id"] for scenario in report["archived_scenarios"]] == ["vps"]
    assert client.post("", json=dict(ENTRY, id=str(uuid4()), scenario="vps")).status_code == 422
    database.physical_homologation.insert_one.assert_not_awaited()
