"""Master-data staging importer. Explicit per-row approval; no operational writes."""
import argparse
import json
import re
from pathlib import Path
from uuid import uuid5, NAMESPACE_URL
from consumer_import import digest, require, normalized, write_new, read_json

GROUPS = {"contacts": "fiado_customers", "suppliers": "suppliers",
          "payment_methods": "payment_methods", "account_categories": "account_categories"}
COLLECTIONS = tuple(GROUPS.values())


def plan(source, approvals, scope):
    require(source.get("format") == "apollo_consumer_master_review_v1", "Formato inválido")
    require(re.fullmatch(r"[a-z0-9_]{1,32}", scope), "Escopo inválido")
    require(set(approvals) == set(GROUPS), "Aprovação explícita por grupo obrigatória")
    docs = {k: [] for k in COLLECTIONS}
    for group, target in GROUPS.items():
        rows = source["collections"][group]
        require(len(rows) <= 5000, "Limite de registros")
        by_id = {r["source_id"]: r for r in rows}
        require(len(by_id) == len(rows) and all(type(i) is int and i > 0 for i in by_id), "ID duplicado ou inválido")
        chosen = approvals[group]
        require(isinstance(chosen, list) and all(type(i) is int and i in by_id for i in chosen), "Aprovação inválida")
        require(len(chosen) == len(set(chosen)), "Aprovação duplicada")
        seen = set()
        for i in sorted(chosen):
            r = by_id[i]
            require(not str(r.get("datadelete", "") or r.get("excluidaem", "")).strip(), "Registro excluído")
            name = str(r.get("nome") or r.get("descricao") or "").strip()
            require(2 <= len(name) <= 250 and not any(ord(c) < 32 for c in name), "Nome inválido")
            item = {"id": str(uuid5(NAMESPACE_URL, f"apollo:consumer:master:{scope}:{group}:{i}")), "name": name}
            if group == "contacts":
                require(r.get("tipo", "").strip() == "CF", "Contato de tipo não homologado")
                item.update(phone=(r.get("fonecelular") or r.get("foneprincipal") or "").strip(),
                            email=(r.get("email") or "").strip(), cpf="", cnpj="", address="", notes="",
                            balance=0, credit_limit=0)
            elif group == "suppliers":
                item.update(phone=(r.get("foneprincipal") or "").strip(), email=(r.get("email") or "").strip(),
                            doc="", cpf="", cnpj="", contact="", address="", supplies="", notes="")
            elif group == "payment_methods":
                require(str(r.get("ativo")).strip() in ("0", "1"), "Status de pagamento inválido")
                # Do not assume card/PIX semantics or fees. All staged methods stay inactive.
                item.update(key=f"consumer-{scope}-{i}", kind="outro", active=False, builtin=False, fee_pct=0, sort=i)
            else:
                kind = {"P": "pagar", "R": "receber"}.get(r.get("tipo", "").strip())
                require(kind is not None, "Tipo financeiro desconhecido")
                item.update(kind=kind)
            identity = (normalized(name), item.get("kind") if group == "account_categories" else "")
            require(identity not in seen, "Nome duplicado; revisar seleção")
            seen.add(identity)
            docs[target].append(item)
    body = {"format": "apollo_consumer_master_lab_v1", "scope": scope,
            "source_sha256": digest(source), "documents": docs}
    return {"plan": body, "sha256": digest(body)}


def execute(wrapper, port, database, action):
    require(re.fullmatch(r"apollo_consumer_master_lab_[a-z0-9_]{1,32}", database), "Somente banco descartável de cadastros")
    require(type(port) is int and 1024 <= port <= 65535, "Porta inválida")
    require(action in ("apply", "rollback"), "Ação inválida")
    body = wrapper["plan"]
    token = wrapper["sha256"]
    require(digest(body) == token and body["format"] == "apollo_consumer_master_lab_v1", "Manifesto inválido")
    require(set(body["documents"]) == set(COLLECTIONS), "Coleções inválidas")
    from pymongo import MongoClient
    journal = "consumer_master_runs"
    with MongoClient(f"mongodb://127.0.0.1:{port}/?directConnection=true", serverSelectionTimeoutMS=5000) as client:
        hello = client.admin.command("hello")
        require(hello.get("setName") and hello.get("isWritablePrimary"), "Replica set local obrigatório")
        db = client[database]
        require(set(db.list_collection_names()) <= set(COLLECTIONS) | {journal}, "Banco contém dados operacionais")
        for k in COLLECTIONS:
            db[k].create_index("id", unique=True)
        def transaction(session):
            # Dedicated laboratory, no application or concurrent external writers.
            current = {k: list(db[k].find({}, {"_id": 0}, session=session)) for k in COLLECTIONS}
            old = db[journal].find_one({"_id": token}, session=session)
            if action == "apply":
                created = {}
                for k in COLLECTIONS:
                    new = []
                    for item in body["documents"][k]:
                        matches = [x for x in current[k] if x["id"] == item["id"] or
                                   (normalized(x["name"]) == normalized(item["name"]) and
                                    (k != "account_categories" or x.get("kind") == item.get("kind"))) or
                                   (k == "payment_methods" and x.get("key") == item.get("key"))]
                        if matches:
                            require(len(matches) == 1 and matches[0] == item, "Conflito; sem sobrescrita")
                        else:
                            new.append(item)
                            current[k].append(item)
                    created[k] = [x["id"] for x in new]
                    if old:
                        require(old["state"] == "applied" and not new, "Lote modificado ou revertido")
                    elif new:
                        db[k].insert_many([dict(x) for x in new], session=session)
                if not old:
                    db[journal].insert_one({"_id": token, "state": "applied", "created": created}, session=session)
                return {"created": {k: len(v) for k,v in created.items()}}
            require(old and old["state"] == "applied", "Lote não encontrado")
            for k in COLLECTIONS:
                wanted = {x["id"]: x for x in body["documents"][k]}
                actual = {x["id"]: x for x in current[k]}
                ids = old["created"][k]
                require(all(i in wanted and actual.get(i) == wanted[i] for i in ids), "Registro alterado; rollback recusado")
                result = db[k].delete_many({"id": {"$in": ids}}, session=session)
                require(result.deleted_count == len(ids), "Rollback incompleto")
            db[journal].update_one({"_id": token}, {"$set": {"state": "rolled_back"}}, session=session)
            return {"removed": {k: len(v) for k,v in old["created"].items()}}
        with client.start_session() as session:
            return session.with_transaction(transaction)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    sub = parser.add_subparsers(dest="action", required=True)
    p = sub.add_parser("preview")
    for arg in ("source", "approvals", "scope", "output"):
        p.add_argument("--" + arg, required=True)
    for action in ("apply", "rollback"):
        p = sub.add_parser(action)
        p.add_argument("--plan", required=True)
        p.add_argument("--confirm-sha256", required=True)
        p.add_argument("--port", type=int, required=True)
        p.add_argument("--database", required=True)
    a = parser.parse_args()
    if a.action == "preview":
        out = Path(a.output).resolve()
        require(not any((p / ".git").exists() for p in out.parents), "Saída privada fora do Git")
        wrapper = plan(read_json(a.source), read_json(a.approvals), a.scope)
        write_new(out, wrapper)
        print(json.dumps({"sha256": wrapper["sha256"], "counts": {k: len(v) for k,v in wrapper["plan"]["documents"].items()}}))
    else:
        wrapper = read_json(a.plan)
        require(a.confirm_sha256 == wrapper["sha256"], "Confirmação inválida")
        print(json.dumps(execute(wrapper, a.port, a.database, a.action)))


if __name__ == "__main__":
    main()
