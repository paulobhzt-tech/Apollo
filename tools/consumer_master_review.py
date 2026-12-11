"""Export review-only master data from a restored local Consumer Firebird copy.
Never connect to an operational database. Keep all output outside Git.
"""
import argparse
import hashlib
import json
import os
import re
import subprocess
from pathlib import Path

FIELDS = {
    "contacts": ("CONTATOS", ["CODIGO", "NOME", "TIPO", "FONEPRINCIPAL", "FONECELULAR", "EMAIL", "DATADELETE"]),
    "suppliers": ("FORNECEDORES", ["CODIGO", "NOME", "RAZAOSOCIAL", "FONEPRINCIPAL", "EMAIL", "DATADELETE"]),
    "payment_methods": ("FORMASPAGAMENTO", ["CODIGO", "DESCRICAO", "ATIVO", "DATADELETE"]),
    "account_categories": ("CATEGORIACONTAS", ["CODIGO", "DESCRICAO", "TIPO", "CODIGOPAI", "EXCLUIDAEM"]),
}


def normalize_rows(kind, rows):
    seen = set()
    result = []
    _, fields = FIELDS[kind]
    for row in rows:
        if len(row) != len(fields):
            raise ValueError("Unexpected source field count")
        record = dict(zip((f.lower() for f in fields), row))
        key = int(record.pop("codigo"))
        if key <= 0 or key in seen:
            raise ValueError("Duplicate or invalid source ID")
        seen.add(key)
        record["source_id"] = key
        record["review_required"] = True
        result.append(record)
    return result


def query_local(db, kind):
    table, fields = FIELDS[kind]
    # Fixed allowlist only; no credentials, document numbers, balances or transactions.
    expr = " || ascii_char(9) || ".join(
        f"coalesce(replace(replace(replace(cast({f} as varchar(1000)),ascii_char(9),' '),ascii_char(13),' '),ascii_char(10),' '),'')"
        for f in fields)
    sql = f"set heading off;\nset width linha 8192;\nselect {expr} as linha from {table} order by codigo;\n"
    proc = subprocess.run(["isql-fb", "-b", "-ch", "UTF8", "-user", "SYSDBA", str(db)],
                          input=sql, text=True, capture_output=True, check=True, timeout=120)
    if proc.stderr.strip():
        raise ValueError("Firebird query failed; inspect locally")
    return normalize_rows(kind, [line.rstrip(" ").split("\t") for line in proc.stdout.splitlines() if line.strip()])


def prepare(db):
    db = Path(db).resolve(strict=True)
    if db.suffix.lower() != ".fdb" or not db.is_file() or not db.name.startswith("consumer_review_"):
        raise ValueError("Use a separately restored local consumer_review_*.fdb copy")
    return {"format": "apollo_consumer_master_review_v1", "status": "REVIEW_ONLY",
            "collections": {kind: query_local(db, kind) for kind in FIELDS},
            "excluded": ["passwords", "user_credentials", "documents", "balances", "sales", "payments",
                         "stock_movements", "addresses", "fiscal_history"]}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--restored-copy", required=True)
    parser.add_argument("--output", required=True)
    args = parser.parse_args()
    out = Path(args.output).resolve()
    # Deny output inside a Git checkout, including nested paths.
    if any((p / ".git").exists() for p in [out.parent, *out.parents]):
        raise ValueError("Private output must be outside Git")
    data = prepare(args.restored_copy)
    payload = json.dumps(data, ensure_ascii=False, indent=2).encode("utf-8")
    fd = os.open(out, os.O_WRONLY | os.O_CREAT | os.O_EXCL, 0o600)
    with os.fdopen(fd, "wb") as handle:
        handle.write(payload)
    print(json.dumps({"counts": {k: len(v) for k, v in data["collections"].items()},
                      "sha256": hashlib.sha256(payload).hexdigest()}))


if __name__ == "__main__":
    main()
