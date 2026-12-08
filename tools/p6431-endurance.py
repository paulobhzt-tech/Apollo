"""Persistent fictitious scenario runner for the dedicated Docker Desktop lab."""
import argparse
from datetime import datetime, timezone
import hashlib
import json
import os
from pathlib import Path
import re
import signal
import ssl
import subprocess
import sys
import tempfile
import time
from urllib.error import URLError
from urllib.request import urlopen
from uuid import uuid4
from zoneinfo import ZoneInfo

from cryptography.fernet import Fernet
from pymongo import MongoClient

ROOT = Path(__file__).resolve().parents[1]
BACKEND = Path("/app/backend")
MANIFEST = Path("/app/web/build-integrity.json")
P45_CA_LINK = Path("/tmp/apollo-p41-tls")
MONGO = "mongodb://127.0.0.1:27017/?replicaSet=apollo&directConnection=true"
ORIGIN = "https://127.0.0.1:18001"
MINIMUM_SECONDS = 8 * 60 * 60
CYCLE_INTERVAL = 120


class Endurance:
    def __init__(self, sha: str, output: Path, smoke: bool, scratch: Path):
        self.sha, self.out, self.smoke, self.scratch = sha, output, smoke, scratch
        self.started = time.monotonic()
        self.last_monotonic = self.started
        self.last_wall = time.time()
        self.cycles, self.backend, self.tls = 0, None, None
        self.cycle = 0
        self.mongo_ready = False
        self.env = {
            **os.environ, "MONGO_URL": MONGO, "APOLLO_DISPOSABLE_TESTS": "1", "APOLLO_LOAD_PORT": "18001",
            "APOLLO_CASH_MODE": "operator", "APOLLO_DEMO_MODE": "true", "COOKIE_SECURE": "true",
            "CORS_ORIGINS": ORIGIN, "APOLLO_MFA_KEY": Fernet.generate_key().decode(),
            "APOLLO_TEST_CA_PATH": str(scratch / "tls/apollo-local-ca.crt"), "APOLLO_LOAD_MAX_SESSIONS": "100",
            "APOLLO_LOAD_DURABILITY_SECONDS": "0", "APOLLO_REQUIRE_OPERATION_KEYS": "0",
        }
        self.connection = MongoClient(MONGO, serverSelectionTimeoutMS=3000)
        self.sao_paulo = ZoneInfo("America/Sao_Paulo")

    def event(self, kind: str, **fields) -> dict:
        now = datetime.now(timezone.utc)
        record = {"event": kind, "sha": self.sha, "pid": os.getpid(), "cycle": self.cycle,
                  "utc": now.isoformat(), "sao_paulo": now.astimezone(self.sao_paulo).isoformat(),
                  "elapsed_seconds": round(time.monotonic() - self.started, 3), **fields}
        with (self.out / "events.jsonl").open("a", encoding="utf-8") as stream:
            stream.write(json.dumps(record, ensure_ascii=False) + "\n")
            stream.flush()
            os.fsync(stream.fileno())
        return record

    def heartbeat(self) -> None:
        now, wall = time.monotonic(), time.time()
        if now - self.last_monotonic > 60 or abs((wall - self.last_wall) - (now - self.last_monotonic)) > 30:
            raise RuntimeError("Lacuna na medição contínua do laboratório.")
        if (self.out.parent / "stop.request").is_file():
            raise RuntimeError("Capacidade no sistema anfitrião abaixo da reserva.")
        if now - self.last_monotonic < 10:
            return
        previous = self.last_monotonic
        self.last_monotonic, self.last_wall = now, wall
        if self.mongo_ready:
            try:
                self.connection.admin.command("ping")
            except Exception as error:
                raise RuntimeError("MongoDB exclusivo indisponível durante o ensaio.") from error
        cpu = Path("/sys/fs/cgroup/cpu.stat")
        mem = Path("/sys/fs/cgroup/memory.current")
        self.event("heartbeat", gap_seconds=round(now - previous, 3), load_average=os.getloadavg(),
                   runner_cpu_stat=cpu.read_text().splitlines() if cpu.exists() else None,
                   runner_memory_bytes=int(mem.read_text()) if mem.exists() else None,
                   backend_pid=self.backend.pid if self.backend else None)
        if self.backend and self.backend.poll() is not None:
            raise RuntimeError("Backend experimental encerrou inesperadamente.")

    def wait(self, seconds: float) -> None:
        deadline = time.monotonic() + seconds
        while (remaining := deadline - time.monotonic()) > 0:
            self.heartbeat()
            time.sleep(min(remaining, 0.5))

    def start_backend(self, directory: Path) -> None:
        with (directory / "backend.log").open("ab") as log:
            self.backend = self.start_python(
                ["-m", "uvicorn", "server:app", "--host", "127.0.0.1", "--port", "18001",
                 "--ssl-keyfile", str(self.scratch / "tls/server.key"),
                 "--ssl-certfile", str(self.scratch / "tls/server.crt")],
                BACKEND, log,
            )
        for _ in range(40):
            self.heartbeat()
            try:
                with urlopen(ORIGIN + "/api/health/ready", context=self.tls, timeout=2) as response:
                    if json.load(response).get("status") == "ready":
                        return
            except (OSError, URLError):
                self.wait(0.5)
        raise RuntimeError("Backend de ensaio não ficou pronto.")

    @staticmethod
    def stop(process: subprocess.Popen | None) -> None:
        if process and process.poll() is None:
            process.terminate()
            try:
                process.wait(timeout=6)
            except subprocess.TimeoutExpired:
                process.kill()
                process.wait()

    def stop_backend(self) -> None:
        self.stop(self.backend)
        self.backend = None

    def confirm_network_interruption(self) -> None:
        self.stop_backend()
        try:
            urlopen(ORIGIN + "/api/health/ready", context=self.tls, timeout=2).close()
        except URLError:
            self.event("connection_unavailable")
        else:
            raise RuntimeError("A porta experimental respondeu durante a interrupção.")

    def start_python(self, args: list[str], cwd: Path, output) -> subprocess.Popen:
        return subprocess.Popen([sys.executable, "-u", *args], cwd=cwd, env=self.env, stdout=output,
                                stderr=subprocess.STDOUT)

    def run_python(self, args: list[str], cwd: Path, log: Path, timeout: int = 180,
                   restart: Path | None = None) -> None:
        with log.open("ab") as output:
            process = self.start_python(args, cwd, output)
            deadline = time.monotonic() + timeout
            try:
                restarted = False
                while process.poll() is None:
                    self.heartbeat()
                    if time.monotonic() >= deadline:
                        raise TimeoutError(f"Cenário excedeu {timeout}s: {log.name}")
                    if restart and not restarted and (restart / "restart").is_file():
                        self.confirm_network_interruption()
                        self.wait(2)
                        self.start_backend(cwd)
                        (restart / "ready").touch()
                        restarted = True
                        self.event("backend_restarted")
                    self.wait(0.25)
                if process.returncode:
                    raise RuntimeError(f"{log.name} encerrou com código {process.returncode}.")
                if restart and not restarted:
                    raise RuntimeError("Cenário não solicitou o reinício controlado.")
            finally:
                self.stop(process)

    def configure(self, database: str, directory: Path) -> None:
        self.stop_backend()
        self.env["DB_NAME"] = database
        self.run_python([str(BACKEND / "p40_seed_ci.py")], directory, directory / "seed.log")
        self.start_backend(directory)

    def progressive(self) -> None:
        directory = self.out / "progressive"
        (directory / "evidence").mkdir(parents=True)
        self.configure("apollo_p40_browser_load_p6414_" + uuid4().hex[:16], directory)
        self.run_python([str(ROOT / "tools/p45-load.py")], directory, directory / "load.log", 480)
        self.stop_backend()
        self.connection.drop_database(self.env["DB_NAME"])
        self.event("progressive_completed")

    def restaurant(self, directory: Path) -> None:
        self.configure("apollo_p40_browser_p6413_restaurant_" + uuid4().hex[:16], directory)
        restart = self.scratch / f"restart-{self.cycle}"
        restart.mkdir()
        self.env["APOLLO_LAB_RESTART_SIGNAL_DIRECTORY"] = str(restart)
        try:
            self.run_python([str(ROOT / "tools/p6413-restaurant-lab.py")], directory, directory / "restaurant.log",
                            restart=restart)
        finally:
            self.env.pop("APOLLO_LAB_RESTART_SIGNAL_DIRECTORY")
        self.run_python([str(ROOT / "tools/p6413-cash-pairs.py")], directory, directory / "cash-pairs.log")
        self.stop_backend()
        self.connection.drop_database(self.env["DB_NAME"])

    def finance_backup(self, directory: Path) -> None:
        (directory / "evidence").mkdir()
        fixed = "apollo_p40_browser_fictitious"
        restored = "apollo_restore_test_p45_ledger"
        self.configure(fixed, directory)
        self.run_python([str(ROOT / "tools/p45-two-cashiers.py")], directory, directory / "two-cashiers.log")
        self.stop_backend()
        self.env["DB_NAME"] = restored
        self.env["APOLLO_ALLOW_DISPOSABLE_RESTORE"] = "1"
        # The inherited script locates its matching backup relative to its source.
        local_tools = self.scratch / "restore-scripts/tools"
        local_tools.mkdir(parents=True, exist_ok=True)
        restore = local_tools / "p45-ledger-restore.py"
        restore.write_bytes((ROOT / "tools/p45-ledger-restore.py").read_bytes())
        backend_path = local_tools.parent / "backend"
        if not backend_path.is_symlink():
            backend_path.symlink_to(BACKEND)
        evidence_path = local_tools.parent / "evidence"
        if evidence_path.is_symlink():
            evidence_path.unlink()
        evidence_path.symlink_to(directory / "evidence")
        self.run_python([str(restore)], directory, directory / "restore.log")
        # These fixed-name fixtures exist only on the empty, unexposed MongoDB
        # checked at startup. Their backed-up data and logs remain on disk.
        self.connection.drop_database(fixed)
        self.connection.drop_database(restored)

    def run(self) -> None:
        manifest = json.loads(MANIFEST.read_text())
        if manifest.get("commit") != self.sha:
            raise RuntimeError("SHA do manifesto da imagem divergente.")
        internal = {"admin", "config", "local"}
        for _ in range(45):
            try:
                if self.connection.admin.command("hello").get("isWritablePrimary"):
                    break
            except Exception:
                pass
            self.wait(1)
        else:
            raise RuntimeError("Réplica exclusiva indisponível.")
        if set(self.connection.list_database_names()) - internal:
            raise RuntimeError("A réplica de ensaio deve estar vazia.")
        self.mongo_ready = True
        self.event("mongo_ready")
        self.run_python([str(ROOT / "local-server/gerar-certificado.py"), str(self.scratch / "tls"), "127.0.0.1"],
                        self.out, self.out / "tls-setup.log")
        self.tls = ssl.create_default_context(cafile=self.env["APOLLO_TEST_CA_PATH"])
        P45_CA_LINK.symlink_to(self.scratch / "tls")
        if not self.smoke:
            self.progressive()
        while not self.cycles or (not self.smoke and time.monotonic() - self.started < MINIMUM_SECONDS):
            self.cycle += 1
            directory = self.out / f"cycle-{self.cycle:04d}"
            directory.mkdir()
            self.event("cycle_started")
            t = time.monotonic()
            self.restaurant(directory)
            if self.cycle == 1 or self.cycle % 10 == 0:
                self.finance_backup(directory)
            self.cycles += 1
            self.event("cycle_completed")
            if not self.smoke:
                self.wait(max(0, CYCLE_INTERVAL - (time.monotonic() - t)))


def write_manifest(output: Path) -> None:
    with (output / "SHA256SUMS.txt").open("w", encoding="utf-8", newline="\n") as manifest:
        for file in sorted(output.rglob("*")):
            if file.is_file() and file.name != "SHA256SUMS.txt":
                with file.open("rb") as stream:
                    checksum = hashlib.file_digest(stream, "sha256").hexdigest()
                manifest.write(f"{checksum}  {file.relative_to(output).as_posix()}\n")
        manifest.flush()
        os.fsync(manifest.fileno())


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--sha", required=True)
    parser.add_argument("--output", type=Path, required=True)
    parser.add_argument("--smoke", action="store_true")
    args = parser.parse_args()
    if not re.fullmatch(r"[a-f0-9]{40}", args.sha):
        parser.error("Informe um SHA Git completo.")
    output = args.output.resolve()
    output.mkdir()

    def stopped(_signal, _frame):
        raise InterruptedError("Supervisão solicitou encerramento.")

    signal.signal(signal.SIGTERM, stopped)
    signal.signal(signal.SIGINT, stopped)
    with tempfile.TemporaryDirectory(prefix="apollo-p6431-") as private:
        run = Endurance(args.sha, output, args.smoke, Path(private))
        run.event("started", mode="smoke" if args.smoke else "8h", required_seconds=MINIMUM_SECONDS)
        reason = None
        if P45_CA_LINK.exists() or P45_CA_LINK.is_symlink():
            raise RuntimeError("Caminho TLS reservado já existe; use um executor descartável.")
        try:
            run.run()
            if not args.smoke and time.monotonic() - run.started < MINIMUM_SECONDS:
                raise RuntimeError("Duração mínima não atingida.")
        except Exception as error:
            reason = str(error)
        finally:
            run.stop_backend()
            run.connection.close()
            if P45_CA_LINK.is_symlink() and P45_CA_LINK.readlink() == Path(private) / "tls":
                P45_CA_LINK.unlink()
            final = run.event("finished", status="blocked" if reason else "smoke_passed" if args.smoke else "passed",
                              mode="smoke" if args.smoke else "8h", required_seconds=MINIMUM_SECONDS,
                              completed_cycles=run.cycles, reason=reason)
            (output / "result.json").write_text(json.dumps(final, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
            write_manifest(output)
        return int(reason is not None)


if __name__ == "__main__":
    raise SystemExit(main())
