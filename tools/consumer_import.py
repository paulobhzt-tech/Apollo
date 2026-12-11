"""Consumer catalog migration. Offline preview; writes only to a dedicated local Mongo replica.
Never import stock balances, recipes, customer data, sales, passwords or financial history.
"""
import argparse
import base64
import hashlib
import json
import re
import unicodedata
import zipfile
from decimal import Decimal, InvalidOperation
from pathlib import Path
from uuid import NAMESPACE_URL, uuid5

COLLECTIONS = ("environments", "categories", "products")
JOURNAL = "consumer_import_runs"
MAX_JSON = 24 * 1024 * 1024
MAX_IMAGE = 1024 * 1024
MAX_ZIP = 24 * 1024 * 1024


def require(condition, message):
    if not condition:
        raise ValueError(message)


def canonical(value):
    return json.dumps(value, ensure_ascii=False, sort_keys=True, separators=(",", ":"), allow_nan=False).encode("utf-8")


def digest(value):
    return hashlib.sha256(canonical(value)).hexdigest()


def file_hash(path):
    with Path(path).open("rb") as handle:
        return hashlib.file_digest(handle, "sha256").hexdigest()


def read_json(path):
    path = Path(path)
    require(path.stat().st_size <= MAX_JSON, "JSON excede limite")
    def unique(pairs):
        out = {}
        for key, value in pairs:
            require(key not in out, "Chave JSON duplicada")
            out[key] = value
        return out
    return json.loads(path.read_text(encoding="utf-8-sig"), object_pairs_hook=unique,
                      parse_constant=lambda _: (_ for _ in ()).throw(ValueError("Número inválido")))


def write_new(path, value):
    # Never overwrite a prior preview or checkpoint; keep real data local.
    import os
    fd = os.open(path, os.O_WRONLY | os.O_CREAT | os.O_EXCL, 0o600)
    with os.fdopen(fd, "w", encoding="utf-8") as handle:
        json.dump(value, handle, ensure_ascii=False, indent=2, allow_nan=False)


def normalized(value):
    return unicodedata.normalize("NFKC", value).strip().casefold()


def label(value, limit=250):
    require(isinstance(value, str) and 0 < len(value.strip()) <= limit, "Texto inválido")
    require(not any(ord(c) < 32 for c in value), "Texto contém controle")
    return value.strip()


def source_id(value):
    require(type(value) is int and 0 < value <= 2**31 - 1, "ID Consumer inválido")
    return value


def money(value):
    require(isinstance(value, str) and len(value) <= 32 and re.fullmatch(r"\d+(?:\.\d{1,4})?", value), "Valor monetário inválido")
    try:
        amount = Decimal(value)
        require(amount <= Decimal("99999999.99") and amount == amount.quantize(Decimal(".01")),
                "Valor excede limite ou contém fração de centavo; revisar origem")
        return float(amount)
    except InvalidOperation as exc:
        raise ValueError("Valor monetário inválido") from exc


def identifier(scope, kind, key):
    return str(uuid5(NAMESPACE_URL, f"apollo:consumer:{scope}:{kind}:{key}"))


def indexed(rows, kind):
    require(isinstance(rows, list) and len(rows) <= 2000, f"Lista {kind} inválida")
    result = {}
    names = set()
    for row in rows:
        key = source_id(row["source_id"])
        name = normalized(label(row["name"]))
        require(key not in result and name not in names, f"Duplicidade em {kind}")
        result[key] = row
        names.add(name)
    return result


def photo_map(path, expected_hash, candidates):
    if not candidates:
        return {}
    require(path is not None, "Forneça o ZIP de fotos correspondente")
    path = Path(path)
    require(path.stat().st_size <= MAX_ZIP and file_hash(path) == expected_hash, "ZIP de fotos não corresponde ao manifesto")
    result = {}
    with zipfile.ZipFile(path) as archive:
        infos = archive.infolist()
        require(len(infos) <= 2500 and len({x.filename for x in infos}) == len(infos), "ZIP duplicado ou excessivo")
        require(sum(x.file_size for x in infos) <= 40 * 1024 * 1024, "ZIP expandido excede limite")
        by_name = {x.filename: x for x in infos}
        for name in candidates:
            require(isinstance(name, str) and re.fullmatch(r"\d+\.(?:jpg|jpeg|png)", name, re.I), "Nome de foto inválido")
            info = by_name.get(name)
            require(info is not None and 0 < info.file_size <= MAX_IMAGE and not info.is_dir(), "Foto ausente ou excessiva")
            raw = archive.read(info)
            mime = "image/png" if name.lower().endswith(".png") else "image/jpeg"
            require((mime == "image/png" and raw.startswith(b"\x89PNG\r\n\x1a\n")) or
                    (mime == "image/jpeg" and raw.startswith(b"\xff\xd8\xff") and raw.endswith(b"\xff\xd9")),
                    "Assinatura de imagem inválida")
            result[name] = "data:" + mime + ";base64," + base64.b64encode(raw).decode("ascii")
    return result


def build_plan(source, scope, photos=None):
    require(re.fullmatch(r"[a-z0-9][a-z0-9_-]{0,63}", scope), "Escopo inválido")
    require(source.get("format") == "consumer_catalog_staging_v1", "Formato Consumer não reconhecido")
    for field in ("source_sha256", "source_photos_sha256"):
        require(isinstance(source.get(field), str) and re.fullmatch(r"[a-f0-9]{64}", source[field]), "Hash de origem inválido")
    cats = indexed(source["categories"], "categorias")
    sectors = indexed(source["production_sectors"], "setores")
    products = indexed(source["products"], "produtos")
    candidates = [p["photo_candidate"] for p in products.values() if p.get("photo_candidate")]
    require(len(candidates) == len(set(candidates)), "Foto vinculada a mais de um produto")
    images = photo_map(photos, source["source_photos_sha256"], candidates)
    documents = {key: [] for key in COLLECTIONS}
    warnings = []
    sector_keys = {}
    for n, (key, row) in enumerate(sorted(sectors.items())):
        station = "consumer-" + scope + "-" + str(key)
        sector_keys[key] = station
        documents["environments"].append(dict(id=identifier(scope, "sector", key), key=station,
            name=label(row["name"]), auto_print=False, sort=n))
    cat_ids = {}
    for n, (key, row) in enumerate(sorted(cats.items())):
        cat_ids[key] = identifier(scope, "category", key)
        # A category may span sectors; products carry explicit source station.
        documents["categories"].append(dict(id=cat_ids[key], name=label(row["name"]), station="", sort=n))
    codes, bars = set(), set()
    for key, row in sorted(products.items()):
        cat = source_id(row["category_source_id"])
        require(cat in cats, "Categoria de origem ausente")
        sector = row.get("production_source_id")
        require(sector is None or (type(sector) is int and sector in sectors), "Setor de origem ausente")
        flag = row.get("source_kitchen_flag")
        require(flag in ("S", "N") and (flag == "N" or sector is not None), "Produção sem setor confirmado")
        active = row["active"]
        require(type(active) is bool, "Estado do produto inválido")
        price, cost = money(row["price_brl"]), money(row["cost_brl"])
        require(not active or price > 0, "Produto ativo com preço zero; revisar")
        unit = {"un": "un", "kg": "kg", "l": "L", "L": "L"}.get(row["unit"])
        require(unit is not None, "Unidade sem equivalência Apollo")
        code = label(row.get("custom_code") or f"CONSUMER-{key}", 128)
        barcode = label(row["barcode"], 128) if row.get("barcode") else ""
        require(normalized(code) not in codes and (not barcode or normalized(barcode) not in bars), "Código ou código de barras repetido")
        require(not barcode or normalized(barcode) not in codes, "Código de barras conflita com PLU")
        require(normalized(code) not in bars, "PLU conflita com código de barras")
        codes.add(normalized(code))
        if barcode:
            bars.add(normalized(barcode))
        channels = row["source_channels"]
        require(all(type(channels.get(k)) is bool for k in ("desktop", "mobile", "digital_menu")), "Canal inválido")
        enabled = [target for origin, target in (("desktop", "caixa"), ("mobile", "comanda"), ("digital_menu", "qr")) if channels[origin]]
        photo = row.get("photo_candidate")
        if photo:
            require(int(photo.split(".")[0]) == key, "Foto não corresponde ao ID do produto")
        else:
            warnings.append({"source_id": key, "code": "SEM_FOTO"})
        if row.get("source_legacy_price_brl") != row["price_brl"]:
            warnings.append({"source_id": key, "code": "PRECO_DETALHE_DIVERGENTE"})
        documents["products"].append(dict(id=identifier(scope, "product", key), name=label(row["name"]),
            description="", category_id=cat_ids[cat], price=price, cost_price=cost, code=code, barcode=barcode,
            image=images.get(photo, ""), sale_unit=unit, stock_ingredient_id=None, channels=enabled,
            active=active, recipe=[], options=[], station=sector_keys.get(sector, ""), print_ticket=flag == "S"))
    plan = dict(format="apollo_consumer_lab_v1", scope=scope, source_sha256=source["source_sha256"],
                source_catalog_sha256=digest(source), documents=documents, warnings=warnings)
    return {"plan": plan, "sha256": digest(plan)}


def verify_plan(wrapper):
    plan = wrapper["plan"]
    require(wrapper.get("sha256") == digest(plan) and plan.get("format") == "apollo_consumer_lab_v1", "Manifesto adulterado")
    require(set(plan["documents"]) == set(COLLECTIONS), "Coleções inválidas")
    require(isinstance(plan.get("scope"), str) and re.fullmatch(r"[a-z0-9][a-z0-9_-]{0,63}", plan["scope"]), "Escopo inválido")
    fields = {
        "environments": {"id", "key", "name", "auto_print", "sort"},
        "categories": {"id", "name", "station", "sort"},
        "products": {"id", "name", "description", "category_id", "price", "cost_price",
                     "code", "barcode", "image", "sale_unit", "stock_ingredient_id",
                     "channels", "active", "recipe", "options", "station", "print_ticket"},
    }
    for key in COLLECTIONS:
        rows = plan["documents"][key]
        require(isinstance(rows, list) and len(rows) <= 2000, "Coleção excessiva ou inválida")
        seen = set()
        for doc in rows:
            require(isinstance(doc, dict) and set(doc) == fields[key], "Campos de cadastro não autorizados")
            require(isinstance(doc["id"], str) and re.fullmatch(r"[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}", doc["id"]), "ID inválido")
            label(doc["name"])
            if key == "environments":
                require(isinstance(doc["key"], str) and re.fullmatch(r"consumer-" + re.escape(plan["scope"]) + r"-[1-9][0-9]*", doc["key"]), "Setor inválido")
                require(doc["auto_print"] is False, "Impressão automática não autorizada")
            if key != "products":
                require(type(doc["sort"]) is int and 0 <= doc["sort"] < 2000, "Ordenação inválida")
            if key == "products":
                label(doc["code"], 128)
                if doc["barcode"]:
                    label(doc["barcode"], 128)
                require(isinstance(doc["barcode"], str), "Código de barras inválido")
            keys = identities(key, doc)
            require(not seen.intersection(keys), "Cadastro duplicado")
            seen.update(keys)
    cats = {d["id"] for d in plan["documents"]["categories"]}
    sectors = {d["key"] for d in plan["documents"]["environments"]}
    for doc in plan["documents"]["categories"]:
        require(doc["station"] == "", "Categoria com setor não autorizado")
    for doc in plan["documents"]["products"]:
        require(isinstance(doc["category_id"], str) and doc["category_id"] in cats, "Categoria ausente")
        require(isinstance(doc["station"], str) and (not doc["station"] or doc["station"] in sectors), "Setor ausente")
        require(doc["stock_ingredient_id"] is None and doc["recipe"] == [] and doc["options"] == [], "Vínculos operacionais não autorizados")
        require(doc["description"] == "" and doc["sale_unit"] in ("un", "kg", "L"), "Cadastro de produto inválido")
        require(type(doc["active"]) is bool and type(doc["print_ticket"]) is bool and (not doc["print_ticket"] or doc["station"]), "Estado de produto inválido")
        for field in ("price", "cost_price"):
            v = doc[field]
            require(type(v) in (int, float) and 0 <= v <= 99999999.99 and Decimal(str(v)) == Decimal(str(v)).quantize(Decimal(".01")), "Preço ou custo inválido")
        require(not doc["active"] or doc["price"] > 0, "Produto ativo sem preço")
        channels = doc["channels"]
        require(isinstance(channels, list) and all(isinstance(c, str) and c in ("caixa", "comanda", "qr") for c in channels) and len(channels) == len(set(channels)), "Canal inválido")
        image = doc["image"]
        require(isinstance(image, str) and len(image) <= 1400000, "Imagem inválida")
        if image:
            match = re.fullmatch(r"data:image/(png|jpeg);base64,([A-Za-z0-9+/]+={0,2})", image)
            require(match is not None, "Imagem não autorizada")
            raw = base64.b64decode(match.group(2), validate=True)
            require(0 < len(raw) <= MAX_IMAGE and ((match.group(1) == "png" and raw.startswith(b"\x89PNG\r\n\x1a\n")) or (match.group(1) == "jpeg" and raw.startswith(b"\xff\xd8\xff") and raw.endswith(b"\xff\xd9"))), "Assinatura de imagem inválida")
    return plan


def identities(collection, doc):
    keys = {("id", doc["id"]), ("name", normalized(doc["name"]))}
    if collection == "environments":
        keys.add(("key", doc["key"]))
    if collection == "products":
        keys.update(("code", normalized(doc[k])) for k in ("code", "barcode") if doc.get(k))
    return keys


def compare(plan, existing):
    changes = {key: [] for key in COLLECTIONS}
    skipped = {key: 0 for key in COLLECTIONS}
    for key in COLLECTIONS:
        known = existing[key]
        for wanted in plan["documents"][key]:
            matches = [doc for doc in known if identities(key, doc) & identities(key, wanted)]
            if matches:
                require(len(matches) == 1 and matches[0] == wanted, f"Conflito em {key}; nenhuma sobrescrita autorizada")
                skipped[key] += 1
            else:
                changes[key].append(wanted)
                known = known + [wanted]
    return changes, skipped


def rollback_check(plan, existing, created):
    removals = {}
    for key in COLLECTIONS:
        wanted = {doc["id"]: doc for doc in plan["documents"][key]}
        current = {doc["id"]: doc for doc in existing[key]}
        ids = created[key]
        require(len(ids) == len(set(ids)) and all(i in wanted and current.get(i) == wanted[i] for i in ids),
                "Registro alterado ou ausente; rollback recusado")
        removals[key] = ids
    # Prevent removing a dependency of any retained catalog record.
    removed_categories = set(removals["categories"])
    removed_sectors = {d["key"] for d in existing["environments"] if d["id"] in removals["environments"]}
    for p in existing["products"]:
        if p["id"] not in removals["products"]:
            require(p.get("category_id") not in removed_categories and p.get("station") not in removed_sectors,
                    "Produto preservado depende do lote")
    for c in existing["categories"]:
        if c["id"] not in removals["categories"]:
            require(c.get("station") not in removed_sectors, "Categoria preservada depende do lote")
    return removals


def lab_database(port, name):
    # Explicitly refuse production names, remote URIs, config files and inherited credentials.
    require(re.fullmatch(r"apollo_consumer_lab_[a-z0-9_]{1,32}", name), "Somente banco exclusivo apollo_consumer_lab_*")
    require(1024 <= port <= 65535, "Porta local inválida")
    from pymongo import MongoClient
    client = MongoClient(f"mongodb://127.0.0.1:{port}/?directConnection=true", serverSelectionTimeoutMS=5000)
    hello = client.admin.command("hello")
    require(hello.get("setName") and hello.get("isWritablePrimary"), "Replica set local primário obrigatório")
    return client, client[name]


def execute_lab(wrapper, port, database, action):
    plan = verify_plan(wrapper)
    token = wrapper["sha256"]
    client, db = lab_database(port, database)
    try:
        # This dedicated database must not be connected to an application or contain
        # operational history. Do not run alongside other writers.
        require(set(db.list_collection_names()) <= set(COLLECTIONS) | {JOURNAL}, "Banco contém coleções não autorizadas")
        for key in COLLECTIONS:
            db[key].create_index("id", unique=True)
        def transaction(session):
            existing = {k: list(db[k].find({}, {"_id": 0}, session=session)) for k in COLLECTIONS}
            old = db[JOURNAL].find_one({"_id": token}, session=session)
            if action == "apply":
                changes, skipped = compare(plan, existing)
                if old:
                    require(old["state"] == "applied" and not any(changes.values()), "Lote já revertido ou alterado")
                    return {"created": {k: 0 for k in COLLECTIONS}, "skipped": skipped}
                created = {k: [doc["id"] for doc in changes[k]] for k in COLLECTIONS}
                for key in COLLECTIONS:
                    if changes[key]:
                        db[key].insert_many([dict(doc) for doc in changes[key]], session=session)
                db[JOURNAL].insert_one({"_id": token, "state": "applied", "created": created}, session=session)
                return {"created": {k: len(v) for k, v in created.items()}, "skipped": skipped}
            require(old and old["state"] == "applied", "Lote aplicado não encontrado")
            removals = rollback_check(plan, existing, old["created"])
            for key in reversed(COLLECTIONS):
                result = db[key].delete_many({"id": {"$in": removals[key]}}, session=session)
                require(result.deleted_count == len(removals[key]), "Rollback incompleto")
            db[JOURNAL].update_one({"_id": token}, {"$set": {"state": "rolled_back"}}, session=session)
            return {"removed": {k: len(v) for k, v in removals.items()}}
        with client.start_session() as session:
            return session.with_transaction(transaction)
    finally:
        client.close()


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    subs = parser.add_subparsers(dest="action", required=True)
    preview = subs.add_parser("preview")
    preview.add_argument("--catalog", required=True)
    preview.add_argument("--photos")
    preview.add_argument("--scope", required=True)
    preview.add_argument("--output", required=True)
    for action in ("apply", "rollback"):
        cmd = subs.add_parser(action)
        cmd.add_argument("--plan", required=True)
        cmd.add_argument("--confirm-sha256", required=True)
        cmd.add_argument("--port", type=int, required=True)
        cmd.add_argument("--database", required=True)
    args = parser.parse_args()
    if args.action == "preview":
        wrapper = build_plan(read_json(args.catalog), args.scope, args.photos)
        write_new(args.output, wrapper)
        print(json.dumps({"sha256": wrapper["sha256"], "counts": {k: len(v) for k, v in wrapper["plan"]["documents"].items()},
                          "warnings": len(wrapper["plan"]["warnings"])}))
    else:
        wrapper = read_json(args.plan)
        require(wrapper["sha256"] == args.confirm_sha256, "Confirmação não corresponde à prévia")
        print(json.dumps(execute_lab(wrapper, args.port, args.database, args.action)))


if __name__ == "__main__":
    main()
