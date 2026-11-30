"""Retain verified-format backup pairs in a dedicated rclone prefix."""
import json
import os
import re
import subprocess
from datetime import datetime, timedelta, timezone

NAME = re.compile(r"apollo-([0-9]{8}T[0-9]{6}Z)-[A-Za-z0-9]{8}\.archive\.gz\.age")


def retain(remote: str, days: int, minimum: int) -> None:
    if not 1 <= days <= 3650 or not 2 <= minimum <= 10000:
        raise ValueError("Política de retenção inválida")
    paths = {
        row["Path"] for row in json.loads(subprocess.check_output(
            ["rclone", "lsjson", "--files-only", "--max-depth", "1", remote], text=True))
    }
    pairs = []
    for name in paths:
        match = NAME.fullmatch(name)
        if match and name + ".sha256" in paths:
            stamp = datetime.strptime(match[1], "%Y%m%dT%H%M%SZ").replace(tzinfo=timezone.utc)
            pairs.append((stamp, name))
    cutoff = datetime.now(timezone.utc) - timedelta(days=days)
    for stamp, name in sorted(pairs, reverse=True)[minimum:]:
        if stamp >= cutoff:
            continue
        destination = f"{remote.rstrip('/')}/{name}"
        # A partially deleted pair must never appear available to restore.
        subprocess.run(["rclone", "deletefile", destination + ".sha256"], check=True)
        subprocess.run(["rclone", "deletefile", destination], check=True)
        print(f"Retenção removeu {name}")


if __name__ == "__main__":
    retain(os.environ["APOLLO_BACKUP_REMOTE"], int(os.environ.get("APOLLO_BACKUP_KEEP_DAYS", "30")),
           int(os.environ.get("APOLLO_BACKUP_KEEP_MINIMUM", "8")))
