#!/usr/bin/env bash
set -euo pipefail
package=$(realpath -e -- "${1:?Informe o diretório do artefato extraído}")
commit=${2:?Informe o SHA de código da execução aprovada}
[[ "$commit" =~ ^[a-f0-9]{40}$ ]]
cd "$package"
test "$(cat source-commit.txt)" = "$commit"
sha256sum --strict -c SHA256SUMS.txt
python3 -I - "$commit" <<'PY'
import hashlib
import json
import re
import sys
import tarfile
from pathlib import Path

commit = sys.argv[1]
expected_image = Path("docker-image-id.txt").read_text().strip()
expected_tag = f"apollo-p63-candidata:{commit}"
assert re.fullmatch(r"sha256:[a-f0-9]{64}", expected_image)
assert json.loads(Path("build-integrity.json").read_text())["commit"] == commit
with tarfile.open("Apollo-P63-Espeteria-Candidata.tar.gz", "r:gz") as archive:
    manifest = json.load(archive.extractfile("manifest.json"))
    assert len(manifest) == 1 and manifest[0]["RepoTags"] == [expected_tag]
    config = archive.getmember(manifest[0]["Config"])
    assert config.isfile() and config.size <= 1_048_576
    assert "sha256:" + hashlib.sha256(archive.extractfile(config).read()).hexdigest() == expected_image
    try:
        index = archive.getmember("index.json")
    except KeyError:
        index = None
    if index:
        assert index.isfile() and index.size <= 1_048_576
        descriptors = json.load(archive.extractfile(index))["manifests"]
        matching = False
        for descriptor in descriptors:
            digest = descriptor["digest"]
            assert re.fullmatch(r"sha256:[a-f0-9]{64}", digest)
            entry = archive.getmember("blobs/sha256/" + digest.split(":")[1])
            assert entry.isfile() and entry.size == descriptor["size"] and entry.size <= 1_048_576
            payload = archive.extractfile(entry).read()
            assert "sha256:" + hashlib.sha256(payload).hexdigest() == digest
            matching |= json.loads(payload).get("config", {}).get("digest") == expected_image
        assert matching, "Configuração esperada ausente do índice OCI"
print(expected_tag, expected_image)
PY
