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
    "windows": ("Windows 11", "Instale, atualize, desinstale e reinstale em perfil de teste. Rode a PWA e execute o rollback.",
                "Os atalhos, a PWA e o Print Bridge funcionam. O rollback restaura a versão e as configurações."),
    "login-pin": ("Login e PIN", "Entre com a senha de um usuário fictício e troque de operador por PIN. Confira o perfil e encerre a sessão.",
                  "A sessão pertence ao operador correto, aplica as permissões do perfil e encerra o acesso ao sair."),
    "cash": ("Caixa", "Em turnos de teste, registre abertura, suprimento, sangria, venda, estorno e fechamento.",
             "Os eventos aparecem por operador e turno, com diferença de R$ 0,00."),
    "tables": ("Mesas", "Abra duas mesas fictícias. Lance itens em uma, transfira parte do pedido e revise as duas comandas.",
               "Os itens ficam nas comandas corretas. Quantidades, observações e totais conciliam."),
    "counter": ("Balcão", "Localize um produto pelo nome, informe a quantidade, registre uma observação e conclua a venda de teste.",
                "A conferência exibe os itens, as quantidades e o total corretos e a venda tem um único comprovante."),
    "android": ("Android", "Instale a PWA, entre por PIN, abra uma mesa fictícia e envie um pedido após reconectar.",
                "O rascunho é preservado e a cozinha recebe um único pedido."),
    "iphone": ("iPhone", "Instale via Safari, crie um rascunho, encerre a PWA sem rede e reabra ao reconectar.",
               "O rascunho reaparece e o pedido sincroniza uma única vez."),
    "kds": ("Cozinha", "Envie um pedido fictício com itens de cozinha e bar. Na fila da cozinha, inicie o preparo e marque como pronto.",
            "A cozinha mostra apenas seus itens e o terminal do garçom recebe a atualização."),
    "bar": ("Bar", "Abra a fila do bar para o mesmo pedido fictício. Aceite e prepare a bebida. Marque a bebida como pronta.",
            "O bar mostra apenas seus itens. A etapa da bebida avança de forma independente da etapa da cozinha."),
    "epson": ("Epson", "Imprima cozinha, bar, pré-conta, comprovante e fechamento. Reimprima com identificação e simule falta de papel em teste.",
              "Setores e tipos de comprovante saem corretos. A retomada da fila é conferida no papel e no registro do agente."),
    "cut": ("Corte", "Em uma Epson com cortador configurado, envie uma amostra e observe o fim da impressão.",
            "O equipamento separa a via no local esperado e preserva todo o conteúdo impresso."),
    "copies": ("Duas vias", "Envie o teste de duas vias e anote separadamente o retorno de cada envio e as folhas físicas.",
               "Duas vias separadas e legíveis são identificadas como 1 de 2 e 2 de 2."),
    "division": ("Divisão de conta", "Divida por pessoa, item e cota. Quite cotas em caixas distintos e estorne uma cota fictícia.",
                 "Itens indivisíveis permanecem inteiros. Recibos, arredondamentos e estorno conciliam sem duplicação."),
    "mixed": ("Pagamento misto", "Registre uma venda fictícia com dinheiro e cartão. Confira os valores por forma e a prévia de troco.",
              "As parcelas conciliam com o total da venda e o troco corresponde ao valor entregue em dinheiro."),
    "pix": ("PIX manual", "Use uma referência fictícia para registrar um PIX manual e confira a descrição no comprovante.",
            "O registro vincula a referência à venda e identifica a conferência manual de forma inequívoca."),
    "refund": ("Estorno", "Em um turno de teste posterior, estorne parte de um item vendido e confira o comprovante original.",
               "O estorno tem registro próprio, mantém o comprovante original e repõe somente a quantidade estornada."),
    "stock": ("Estoque", "Venda uma porção com insumos fictícios e estorne parte dos itens.",
              "O débito da ficha técnica e a devolução proporcional conciliam com o inventário."),
    "offline": ("Offline", "Desconecte o terminal de teste, deixe um pedido em rascunho e reabra o aplicativo ainda sem rede.",
                "O rascunho é recuperado. Operações que exigem o servidor informam o bloqueio e preservam o estado local."),
    "sync": ("Sincronização", "Interrompa a rede durante um pedido, reinicie o terminal experimental e restabeleça a conexão.",
             "A fila persiste, a sincronização retoma e o recibo original permanece rastreável."),
    "backup": ("Backup", "Confira entregas externas consecutivas e restaure uma cópia em banco de teste isolado.",
               "O manifesto confere e o relatório registra o intervalo, RPO e RTO observados."),
    "recovery": ("Recuperação", "Valide e restaure uma cópia fictícia em laboratório. No laboratório VPS autorizado, confira a saúde, confirme o SHA e verifique o rollback.",
                 "Pedidos, estoque e caixa reconciliam. RPO e RTO são medidos e o rollback preserva os dados fictícios."),
}
LEGACY_SCENARIOS = {
    "payments": ("Pagamentos", "Divida uma conta fictícia, liquide as cotas em dois caixas e estorne uma cota.",
                 "Os recibos e estornos conciliam sem duplicidade e a diferença é de R$ 0,00."),
    "vps": ("VPS", "No laboratório autorizado, confira saúde e versão, realize uma operação fictícia e valide o rollback.",
            "O laboratório retorna ao SHA anterior, com dados fictícios preservados."),
}


class Attempt(BaseModel):
    model_config = ConfigDict(str_strip_whitespace=True, extra="forbid")
    id: str = Field(min_length=12, max_length=64, pattern=r"^[A-Za-z0-9-]+$")
    sha: str = Field(pattern=r"^[a-f0-9]{40}$")
    scenario: str
    equipment: str = Field(min_length=2, max_length=160)
    operating_system: str = Field(min_length=1, max_length=160)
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
    archived_ids = {attempt["scenario"] for attempt in attempts}
    return {
        "sha": sha,
        "scenarios": [{"id": key, "title": title, "instructions": instructions, "expected": expected}
                      for key, (title, instructions, expected) in SCENARIOS.items()],
        "archived_scenarios": [
            {"id": key, "title": title, "instructions": instructions, "expected": expected}
            for key, (title, instructions, expected) in LEGACY_SCENARIOS.items() if key in archived_ids
        ],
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
