"""Check the separately published backup state without contacting the remote."""
import json
import sys
from datetime import datetime, timezone
from pathlib import Path


def status(path, now, limit_minutes=30):
    try:
        history = json.loads(path.read_text(encoding="utf-8"))
        if not isinstance(history, list) or not all(isinstance(row, dict) for row in history):
            return "estado inválido"
        verified = next((row for row in history if row.get("status") == "verified"), None)
        if not verified:
            return "nenhuma cópia verificada"
        age = (now - datetime.fromisoformat(verified["at"])).total_seconds()
        if age < 0:
            return "relógio inconsistente"
        if history[0].get("status") == "failed":
            return "execução mais recente falhou"
        if age > limit_minutes * 60:
            return "cópia verificada atrasada"
    except (OSError, ValueError, KeyError, TypeError):
        return "estado ausente ou inválido"
    return "cópia em dia"


if __name__ == "__main__":
    if len(sys.argv) != 2:
        sys.exit("Uso: check-status.py /caminho/status.json")
    result = status(Path(sys.argv[1]), datetime.now(timezone.utc))
    print(result)
    sys.exit(0 if result == "cópia em dia" else 1)
