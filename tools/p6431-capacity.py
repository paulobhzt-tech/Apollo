"""Check free capacity and optionally supervise only the command started here."""
import argparse
from datetime import datetime, timezone
import json
import os
from pathlib import Path
import shutil
import signal
import subprocess
import sys
import time

MIB = 1024 * 1024


def capacity(paths: list[Path]) -> dict:
    disks = []
    for path in paths:
        available = shutil.disk_usage(path).free
        inodes = None
        if hasattr(os, "statvfs"):
            stats = os.statvfs(path)
            if stats.f_files:
                inodes = stats.f_favail
        disks.append({"path": str(path.resolve()), "free_mib": available // MIB, "free_inodes": inodes})
    memory = {}
    meminfo = Path("/proc/meminfo")
    if meminfo.is_file():
        for line in meminfo.read_text().splitlines():
            key, value = line.split(":", 1)
            if key in {"MemAvailable", "SwapTotal", "SwapFree"}:
                memory[key] = int(value.split()[0]) // 1024
    return {"utc": datetime.now(timezone.utc).isoformat(), "disks": disks, "memory_mib": memory}


def limit_reason(snapshot: dict, args: argparse.Namespace) -> str | None:
    for disk in snapshot["disks"]:
        if disk["free_mib"] < args.min_free_mib:
            return f"Espaço abaixo de {args.min_free_mib} MiB em {disk['path']}"
        inodes = disk["free_inodes"]
        if inodes is not None and inodes < args.min_free_inodes:
            return f"Inodes abaixo de {args.min_free_inodes} em {disk['path']}"
    if args.min_memory_mib and snapshot["memory_mib"].get("MemAvailable", 0) < args.min_memory_mib:
        return f"Memória disponível abaixo de {args.min_memory_mib} MiB ou indisponível para leitura"
    return None


def stop_child(child: subprocess.Popen) -> None:
    if child.poll() is not None:
        return
    if os.name == "posix":
        os.killpg(child.pid, signal.SIGTERM)
    else:
        child.terminate()
    try:
        child.wait(timeout=20)
    except subprocess.TimeoutExpired:
        if os.name == "posix":
            os.killpg(child.pid, signal.SIGKILL)
        else:
            child.kill()
        child.wait()


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--path", type=Path, action="append", required=True)
    parser.add_argument("--min-free-mib", type=int, required=True)
    parser.add_argument("--min-free-inodes", type=int, default=10000)
    parser.add_argument("--min-memory-mib", type=int, default=0)
    parser.add_argument("--interval", type=float, default=10)
    parser.add_argument("--log", type=Path)
    parser.add_argument("command", nargs=argparse.REMAINDER)
    args = parser.parse_args()
    if min(args.min_free_mib, args.min_free_inodes, args.min_memory_mib) < 0 or args.interval < 0.1:
        parser.error("Use limites não negativos e intervalo de pelo menos 0,1 segundo.")
    command = args.command[1:] if args.command[:1] == ["--"] else args.command

    def check() -> str | None:
        snapshot = capacity(args.path)
        reason = limit_reason(snapshot, args)
        record = json.dumps({**snapshot, "blocking": reason}, ensure_ascii=False)
        if args.log:
            with args.log.open("a", encoding="utf-8") as log:
                log.write(record + "\n")
                log.flush()
                os.fsync(log.fileno())
        if reason or not command or args.log is None:
            print(record, file=sys.stderr, flush=True)
        return reason

    if check():
        return 75
    if not command:
        return 0

    def interrupted(_number, _frame):
        raise InterruptedError("Supervisor interrompido")

    signal.signal(signal.SIGTERM, interrupted)
    child = subprocess.Popen(command, start_new_session=(os.name == "posix"))
    try:
        while True:
            try:
                code = child.wait(timeout=args.interval)
                return code if code >= 0 else 128 - code
            except subprocess.TimeoutExpired:
                if check():
                    return 75
    except (KeyboardInterrupt, InterruptedError):
        return 130
    finally:
        stop_child(child)


if __name__ == "__main__":
    raise SystemExit(main())
