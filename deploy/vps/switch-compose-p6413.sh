#!/usr/bin/env bash
# Switch only an already installed P64.13 laboratory project.
set -euo pipefail
umask 077
if [[ $# -ne 6 || ! "$1" =~ ^apollo-p6413-[a-z0-9][a-z0-9-]{0,40}$ ||
      ! "$4" =~ ^[a-f0-9]{40}$ || ! "$6" =~ ^[a-f0-9]{40}$ || "$4" == "$6" ]]; then
  echo "Uso: $0 projeto-lab arquivo-env imagem-candidata sha-candidato imagem-anterior sha-anterior" >&2
  exit 2
fi
project=$1
env_file="$(realpath -e -- "$2")"
candidate=$3
candidate_commit=$4
previous=$5
previous_commit=$6
directory="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd)"
compose=(docker compose -p "$project" --env-file "$env_file" -f "$directory/compose.p6413-lab.yaml")

# Serialize switch attempts in the protected lab configuration directory.
exec 9>"$env_file.$project.lock"
flock -n 9
compose_with() {
  local image=$1
  shift
  APOLLO_IMAGE="$image" "${compose[@]}" "$@"
}

verify() {
  local image=$1 commit=$2
  compose_with "$image" exec -T apollo python - "$commit" <<'PYTHON'
import json
import sys
from urllib.request import urlopen

origin = "http://127.0.0.1:10000"
with urlopen(origin + "/api/health/ready", timeout=2) as response:
    if json.load(response)["status"] != "ready":
        raise SystemExit("Serviço indisponível")
with urlopen(origin + "/build-integrity.json", timeout=2) as response:
    if json.load(response)["commit"] != sys.argv[1]:
        raise SystemExit("SHA da aplicação divergente")
PYTHON
}

await_release() {
  for attempt in {1..30}; do
    if verify "$1" "$2" >/dev/null 2>&1; then
      return 0
    fi
    sleep 2
  done
  return 1
}

docker image inspect "$candidate" "$previous" >/dev/null
compose_with "$previous" config --quiet
verify "$previous" "$previous_commit"
if compose_with "$candidate" up -d --no-deps apollo && await_release "$candidate" "$candidate_commit"; then
  printf 'Candidata acessível no projeto %s, SHA %s\n' "$project" "$candidate_commit"
  exit 0
fi
echo 'Candidata indisponível. Restaurando a imagem anterior com o volume atual.' >&2
if compose_with "$previous" up -d --no-deps apollo && await_release "$previous" "$previous_commit"; then
  printf 'Rollback verificado no projeto %s, SHA %s\n' "$project" "$previous_commit" >&2
  exit 1
fi
echo 'Rollback automático não confirmado. Mantenha o projeto isolado para diagnóstico.' >&2
exit 2
