"""Experimental physical acceptance records for fictitious scenarios."""
import os
import re
from datetime import datetime, timezone
from typing import Literal

from fastapi import APIRouter, Depends, HTTPException, Response
from pydantic import BaseModel, ConfigDict, Field
from pymongo.errors import DuplicateKeyError

from lib.auth import require
from lib.db import db

require_admin = require()
router = APIRouter(prefix="/physical-homologation", dependencies=[Depends(require_admin)])
SCENARIOS = {
    "windows": ("Windows 11", "Instale, atualize, desinstale e reinstale em perfil de teste. Execute o rollback.",
                "Os atalhos e o Print Bridge funcionam. O rollback restaura a versão e as configurações."),
    "epson": ("Epson", "Imprima cozinha, bar e pré-conta. Confira corte, duas vias e retomada após falta de papel.",
              "As vias estão legíveis, foram encaminhadas ao setor correto e a fila retoma sem duplicidade."),
    "android": ("Android", "Instale a PWA, entre por PIN, abra uma mesa fictícia e envie um pedido após reconectar.",
                "O rascunho é preservado e a cozinha recebe um único pedido."),
    "iphone": ("iPhone", "Instale via Safari, crie um rascunho, encerre a PWA sem rede e reabra ao reconectar.",
               "O rascunho reaparece e o pedido sincroniza uma única vez."),
    "sync": ("Smart Sync", "Interrompa a rede durante um pedido e reinicie o terminal experimental.",
             "A fila persiste, a sincronização retoma e o recibo original permanece rastreável."),
    "kds": ("KDS", "Envie itens de cozinha e bar de um pedido fictício. Prepare e marque como pronto.",
            "Cada setor recebe os itens corretos e o terminal do garçom indica o pedido pronto."),
    "payments": ("Pagamentos", "Divida uma conta fictícia, liquide as cotas em dois caixas e estorne uma cota.",
                 "Os recibos e estornos conciliam sem duplicidade e a diferença é de R$ 0,00."),
    "stock": ("Estoque", "Venda uma porção com insumos fictícios e estorne parte dos itens.",
              "O débito da ficha técnica e a devolução proporcional conciliam com o inventário."),
    "cash": ("Caixa", "Em turnos de teste, registre abertura, suprimento, sangria, venda, estorno e fechamento.",
             "Os eventos aparecem por operador e turno, com diferença de R$ 0,00."),
    "vps": ("VPS", "No laboratório autorizado, confira saúde e versão, realize uma operação fictícia e valide o rollback.",
             "O laboratório retorna ao SHA anterior, com dados fictícios preservados."),
    "backup": ("Backup", "Confira entregas externas consecutivas e restaure uma cópia em banco de teste isolado.",
               "O manifesto confere e o relatório registra o intervalo, RPO e RTO observados."),
}


class Attempt(BaseModel):
    model_config = ConfigDict(str_strip_whitespace=True, extra="forbid")
    id: str = Field(min_length=12, max_length=64, pattern=r"^[A-Za-z0-9-]+$")
    sha: str = Field(pattern=r"^[a-f0-9]{40}$")
    scenario: str
    equipment: str = Field(min_length=2, max_length=160)
    observed: str = Field(min_length=3, max_length=1500)
    evidence: str = Field(min_length=3, max_length=500)
    status: Literal["approved", "failed", "repeat"]


def active_sha() -> str | None:
    sha = os.environ.get("APOLLO_HOMOLOGATION_SHA", "")
    if (os.environ.get("APOLLO_DEMO_MODE") == "true"
            and db.name.startswith(("apollo_demo_", "apollo_test_"))
            and re.fullmatch(r"[a-f0-9]{40}", sha)):
        return sha
    return None


@router.get("/availability")
async def availability(response: Response):
    response.headers["Cache-Control"] = "no-store"
    return {"enabled": active_sha() is not None}


def require_lab() -> str:
    sha = active_sha()
    if sha is None:
        raise HTTPException(404, "Central disponível somente em laboratório com SHA configurado.")
    return sha


@router.get("")
async def list_attempts(response: Response, sha: str = Depends(require_lab)):
    response.headers["Cache-Control"] = "no-store"
    attempts = await db.physical_homologation.find(
        {"sha": sha}, {"_id": 0}
    ).sort([("recorded_at", 1), ("id", 1)]).to_list(None)
    return {
        "sha": sha,
        "scenarios": [{"id": key, "title": title, "instructions": instructions, "expected": expected}
                      for key, (title, instructions, expected) in SCENARIOS.items()],
        "attempts": attempts,
    }


@router.post("", status_code=201)
async def record_attempt(body: Attempt, response: Response, sha: str = Depends(require_lab),
                         operator: dict = Depends(require_admin)):
    response.headers["Cache-Control"] = "no-store"
    if body.sha != sha:
        raise HTTPException(409, "O SHA do laboratório mudou. Atualize a página e confira o equipamento.")
    if body.scenario not in SCENARIOS:
        raise HTTPException(422, "Cenário inválido.")
    data = {**body.model_dump(mode="json"),
            "operator_id": operator["id"], "operator": operator.get("name") or operator["id"]}
    entry = {**data, "_id": data["id"], "recorded_at": datetime.now(timezone.utc).isoformat()}
    try:
        await db.physical_homologation.insert_one(entry)
    except DuplicateKeyError:
        previous = await db.physical_homologation.find_one({"_id": data["id"]})
        if not previous or any(previous.get(key) != value for key, value in data.items()):
            raise HTTPException(409, "Identificador já utilizado por outro registro.") from None
        response.status_code = 200
        entry = previous
    return {key: value for key, value in entry.items() if key != "_id"}
