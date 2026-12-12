"""Read-only alarm for the history emitted by backup-cloud-state.py."""
import datetime as dt
import json
import re
import sys
from pathlib import Path

def check(events, now):
    if not isinstance(events, list) or not events:
        return "sem histórico"
    if events[0]["status"] == "failed":
        return "falha na última execução"
    if events[0]["status"] not in ("running", "verified"):
        return "estado desconhecido"
    seen = set()
    times = []
    for row in events:
        if row["status"] != "verified":
            continue
        match = re.fullmatch(r"apollo-(\d{8}T\d{6}Z)-[A-Za-z0-9]+\.archive\.gz\.age", row["name"])
        if not match or row["name"] in seen or row["size_bytes"] <= 0 or not re.fullmatch("[a-f0-9]{64}", row["sha256"]):
            return "manifesto inválido ou repetido"
        seen.add(row["name"])
        start = dt.datetime.strptime(match[1], "%Y%m%dT%H%M%SZ").replace(tzinfo=dt.timezone.utc)
        verified = dt.datetime.fromisoformat(row["at"])
        if not start <= verified <= now:
            return "relógio inconsistente"
        times.append((start,verified))
    if len(times) < 2:
        return "histórico insuficiente"
    if (now-times[0][0]).total_seconds() > 900:
        return "última captura confirmada vencida"
    if any(start <= previous or (verified-previous).total_seconds() > 900
           for (start,verified),(previous,_) in zip(times,times[1:])):
        return "intervalo irregular entre capturas"
    return None

if __name__ == "__main__":
    try:
        alarm=check(json.loads(Path(sys.argv[1]).read_text()),dt.datetime.now(dt.timezone.utc))
    except (IndexError, OSError, TypeError, ValueError, KeyError):
        alarm="histórico indisponível ou inválido"
    print(alarm or "janela observada dentro de 900 s")
    sys.exit(2 if alarm else 0)
