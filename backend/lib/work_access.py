"""Server-side employment and weekly access rules."""
from datetime import datetime, timezone
from typing import Literal
from zoneinfo import ZoneInfo

from fastapi import HTTPException
from pydantic import AwareDatetime, BaseModel, ConfigDict, Field, model_validator


ACCESS_TZ = ZoneInfo("America/Sao_Paulo")


class WorkShift(BaseModel):
    model_config = ConfigDict(extra="forbid")
    weekday: int = Field(ge=0, le=6, strict=True)
    start: str = Field(pattern=r"^(?:[01][0-9]|2[0-3]):[0-5][0-9]$")
    end: str = Field(pattern=r"^(?:[01][0-9]|2[0-3]):[0-5][0-9]$")


class WorkAccess(BaseModel):
    model_config = ConfigDict(extra="forbid")
    employment: Literal["efetivo", "temporario", "freelancer"]
    starts_at: AwareDatetime | None = None
    ends_at: AwareDatetime | None = None
    shifts: list[WorkShift] = Field(default_factory=list, max_length=35)

    @model_validator(mode="after")
    def validate_windows(self):
        if self.starts_at and self.ends_at and self.starts_at >= self.ends_at:
            raise ValueError("O término deve ser posterior ao início.")
        if any(shift.start == shift.end for shift in self.shifts):
            raise ValueError("Início e término da jornada devem ser diferentes.")
        return self


def now() -> datetime:
    return datetime.now(timezone.utc)


def denied_reason(employee: dict, at: datetime) -> str | None:
    if employee.get("active") is not True:
        return "disabled"
    policy = employee.get("work_access")
    if not policy:
        return None
    start, end = policy.get("starts_at"), policy.get("ends_at")
    if end and at >= end:
        return "expired"
    if start and at < start:
        return "not_started"
    shifts = policy.get("shifts")
    if not shifts:
        return None
    local = at.astimezone(ACCESS_TZ)
    day, time = local.weekday(), local.strftime("%H:%M")
    for shift in shifts:
        weekday, start, end = shift["weekday"], shift["start"], shift["end"]
        if start < end and day == weekday and start <= time < end:
            return None
        if start > end and ((day == weekday and time >= start) or (day == (weekday + 1) % 7 and time < end)):
            return None
    return "outside_shift"


async def enforce_work_access(employee: dict) -> None:
    at = now()
    reason = denied_reason(employee, at)
    if reason == "expired":
        from lib.db import db
        ends_at = employee["work_access"]["ends_at"]
        await db.employee_audit.update_one(
            {"_id": f"access-expired:{employee['id']}:{ends_at.isoformat()}"},
            {"$setOnInsert": {"action": "access_expired", "employee_id": employee["id"],
                              "actor_id": "system", "at": at, "result": "blocked"}},
            upsert=True,
        )
    if reason:
        raise HTTPException(403, "Acesso indisponível neste horário ou vínculo. Solicite revisão à administração. "
                            "Mantenha os registros pendentes no dispositivo para conciliação autorizada.",
                            headers={"Cache-Control": "no-store"})
