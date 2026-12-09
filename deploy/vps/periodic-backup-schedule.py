"""Run the acceptance captures on monotonic 15-minute deadlines."""
import json
import os
import signal
from pathlib import Path
import subprocess
import sys
import time

INTERVAL = 15 * 60
SLOTS = 32
MAX_LAG = 5


def record(directory, **data):
    with (directory / "schedule.jsonl").open("a", encoding="utf-8") as stream:
        stream.write(json.dumps(data) + "\n")
        stream.flush()
        os.fsync(stream.fileno())


def run(directory, smoke):
    monotonic_start, wall_start = time.monotonic(), time.time()
    record(directory, status="started", smoke=smoke, epoch=wall_start)
    for slot in range(1, (1 if smoke else SLOTS) + 1):
        deadline = monotonic_start + (0 if smoke else slot * INTERVAL)
        while (remaining := deadline - time.monotonic()) > 0:
            time.sleep(min(remaining, 1))
            if abs((time.time() - wall_start) - (time.monotonic() - monotonic_start)) > MAX_LAG:
                raise RuntimeError("Host clock and monotonic elapsed time diverged")
        elapsed = time.monotonic() - monotonic_start
        if time.monotonic() - deadline > MAX_LAG:
            raise RuntimeError(f"Missed capture deadline for slot {slot}")
        record(directory, status="capture_started", slot=slot, elapsed_seconds=elapsed)
        with (directory / f"{slot:02d}.log").open("x", encoding="utf-8") as log:
            command = ["bash", "-c", 'periodic_capture "$1"', "capture", str(slot)]
            with subprocess.Popen(command, stdout=log, stderr=subprocess.STDOUT,
                                  start_new_session=True) as process:
                try:
                    status = process.wait(timeout=INTERVAL - 10)
                except BaseException:
                    os.killpg(process.pid, signal.SIGKILL)
                    raise
                if status:
                    raise subprocess.CalledProcessError(status, command)
        record(directory, status="restored", slot=slot, elapsed_seconds=time.monotonic() - monotonic_start)
    record(directory, status="smoke_passed" if smoke else "periodic_passed",
           elapsed_seconds=time.monotonic() - monotonic_start)


if __name__ == "__main__":
    output = Path(sys.argv[1])
    try:
        run(output, sys.argv[2] == "--periodic-smoke")
    except (RuntimeError, subprocess.SubprocessError, OSError) as error:
        record(output, status="failed", error=str(error))
        raise
