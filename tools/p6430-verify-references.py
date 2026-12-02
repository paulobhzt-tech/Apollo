"""Verify owner-supplied private references without extracting or copying them."""
import argparse
import hashlib
import json
from pathlib import Path, PurePosixPath
from zipfile import ZipFile


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("archive", type=Path)
    args = parser.parse_args()
    manifest_path = (
        Path(__file__).resolve().parents[1]
        / "docs/p64-22/evidencias/originais-manifesto.json"
    )
    entries = json.loads(manifest_path.read_text(encoding="utf-8"))["entries"]
    failures = 0
    with ZipFile(args.archive) as archive:
        by_name = {}
        for member in archive.infolist():
            if not member.is_dir():
                name = PurePosixPath(member.filename).name
                by_name.setdefault(name, []).append(member)
        for entry in entries:
            name = entry["file"]
            matches = by_name.get(name, [])
            if len(matches) != 1:
                reason = "ausente" if not matches else "nome duplicado"
            else:
                with archive.open(matches[0]) as content:
                    digest = hashlib.file_digest(content, "sha256").hexdigest()
                if digest == entry["sha256"]:
                    continue
                reason = "SHA-256 divergente"
            failures += 1
            print(f'{entry["index"]:02d} {reason} {name}')
    print(f"{len(entries) - failures}/{len(entries)} referências verificadas.")
    return int(bool(failures))


if __name__ == "__main__":
    raise SystemExit(main())
