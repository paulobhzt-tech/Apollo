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
    "login-pin": ("Login e PIN", "Entre com a senha de um usuário fictício e troque de operador por PIN. Confira o perfil e encerre a sessão.",
                  "A sessão pertence ao operador correto, aplica as permissões do perfil e encerra o acesso ao sair."),
    "cash": ("Caixa", "Em turnos de teste, registre abertura, suprimento, sangria, venda, estorno e fechamento.",
             "Os eventos aparecem por operador e turno, com diferença de R$ 0,00."),
    "counter": ("Balcão", "Localize um produto pelo nome, informe a quantidade, registre uma observação e conclua a venda de teste.",
                "A conferência exibe os itens, as quantidades e o total corretos e a venda tem um único comprovante."),
    "tables": ("Mesas", "Abra duas mesas fictícias. Lance itens em uma, transfira parte do pedido e revise as duas comandas.",
               "Os itens ficam nas comandas corretas. Quantidades, observações e totais conciliam."),
    "division": ("Divisão de conta", "Divida uma comanda fictícia por pessoa, item e cota. Quite cotas em caixas distintos.",
                 "Itens indivisíveis permanecem inteiros, arredondamentos conciliam e cada cota tem um recibo."),
    "payments": ("Pagamentos", "Divida uma conta fictícia, liquide as cotas em dois caixas e estorne uma cota.",
                 "Os recibos e estornos conciliam sem duplicidade e a diferença é de R$ 0,00."),
    "pix": ("PIX manual", "Use uma referência fictícia para registrar um PIX manual e confira a descrição no comprovante.",
            "O registro vincula a referência à venda e identifica a conferência manual de forma inequívoca."),
    "mixed": ("Pagamento misto", "Registre uma venda fictícia com dinheiro e cartão. Confira os valores por forma e a prévia de troco.",
              "As parcelas conciliam com o total da venda e o troco corresponde ao valor entregue em dinheiro."),
    "refund": ("Estorno", "Em um turno de teste posterior, estorne parte de um item vendido e confira o comprovante original.",
               "O estorno tem registro próprio, mantém o comprovante original e repõe somente a quantidade estornada."),
    "stock": ("Estoque", "Venda uma porção com insumos fictícios e estorne parte dos itens.",
              "O débito da ficha técnica e a devolução proporcional conciliam com o inventário."),
    "android": ("Android", "Instale a PWA, entre por PIN, abra uma mesa fictícia e envie um pedido após reconectar.",
                "O rascunho é preservado e a cozinha recebe um único pedido."),
    "iphone": ("iPhone", "Instale via Safari, crie um rascunho, encerre a PWA sem rede e reabra ao reconectar.",
               "O rascunho reaparece e o pedido sincroniza uma única vez."),
    "kds": ("KDS", "Envie itens de cozinha e bar de um pedido fictício. Prepare e marque como pronto.",
            "Cada setor recebe os itens corretos e o terminal do garçom indica o pedido pronto."),
    "epson": ("Epson", "Imprima cozinha, bar e pré-conta. Confira corte, duas vias e retomada após falta de papel.",
              "As vias estão legíveis, foram encaminhadas ao setor correto e a fila retoma sem duplicidade."),
    "cut": ("Corte", "Em uma Epson com cortador configurado, envie uma amostra e observe o fim da impressão.",
            "O equipamento separa a via no local esperado e preserva todo o conteúdo impresso."),
    "copies": ("Duas vias", "Envie o teste de duas vias e confira as chamadas ao driver e os papéis impressos.",
               "Duas vias separadas e legíveis são identificadas como 1 de 2 e 2 de 2."),
    "sync": ("Smart Sync", "Interrompa a rede durante um pedido e reinicie o terminal experimental.",
             "A fila persiste, a sincronização retoma e o recibo original permanece rastreável."),
    "backup": ("Backup", "Confira entregas externas consecutivas e restaure uma cópia em banco de teste isolado.",
               "O manifesto confere e o relatório registra o intervalo, RPO e RTO observados."),
    "recovery": ("Recuperação", "Valide o manifesto da cópia fictícia e restaure em um ambiente isolado. Cronometre e reconcilie os registros.",
                 "O SHA da cópia confere. Pedidos, estoque e caixa reconciliam, e RPO e RTO são registrados."),
    "vps": ("VPS", "No laboratório autorizado, confira saúde e versão, realize uma operação fictícia e valide o rollback.",
             "O laboratório retorna ao SHA anterior, com dados fictícios preservados."),
}


class Attempt(BaseModel):
    model_config = ConfigDict(str_strip_whitespace=True, extra="forbid")
    id: str = Field(min_length=12, max_length=64, pattern=r"^[A-Za-z0-9-]+$")
    sha: str = Field(pattern=r"^[a-f0-9]{40}$")
    scenario: str
    equipment: str = Field(min_length=2, max_length=160)
    equipment_version: str = Field(min_length=1, max_length=160)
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
    data = {**body.model_dump(mode="json"), "operator_id": operator["id"]}
    entry = {
        **data,
        "_id": body.id,
        "expected": SCENARIOS[body.scenario][2],
        "operator": operator.get("name") or operator["id"],
        "recorded_at": datetime.now(timezone.utc).isoformat(),
    }
    try:
        await db.physical_homologation.insert_one(entry)
    except DuplicateKeyError:
        previous = await db.physical_homologation.find_one({"_id": data["id"]})
        if not previous or any(previous.get(key) != value for key, value in data.items()):
            raise HTTPException(409, "Identificador já utilizado por outro registro.") from None
        response.status_code = 200
        entry = previous
    return {key: value for key, value in entry.items() if key != "_id"}
