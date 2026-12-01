#!/usr/bin/env bash
set -euo pipefail
workspace=$(realpath "${1:?Informe o diretório de laboratório com venv/bin/python}")
sha=${2:?Informe o SHA completo da candidata}
mode=${3:-endurance}
[[ "$sha" =~ ^[0-9a-f]{40}$ ]]
[[ "$mode" == preflight || "$mode" == endurance ]]
test -x "$workspace/venv/bin/python"
scripts=$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)
repo=$(git -C "$scripts" rev-parse --show-toplevel)
mkdir -p "$workspace/attempts"
exec 9>"$workspace/experiment.lock"
flock -n 9
attempt=$(mktemp -d "$workspace/attempts/$mode.XXXXXXXX")
ln -s "$workspace/venv" "$attempt/venv"
export APOLLO_P6417_LAB_RUN_ID
APOLLO_P6417_LAB_RUN_ID=$(printf '%s' "${attempt##*.}" | tr '[:upper:]' '[:lower:]')
export APOLLO_P6417_LAB_REPLICA=p6421
export APOLLO_P6417_MONGO_NAME=apollo-p6421-mongo
export APOLLO_P6417_REUSE_MONGO=1
export APOLLO_P6417_ENDURANCE_ONLY=1
export APOLLO_P6417_PREFLIGHT_ONLY=0
if [[ "$mode" == preflight ]]; then APOLLO_P6417_PREFLIGHT_ONLY=1; fi
printf '%s\n' "$attempt"
exec bash "$scripts/run-lab.sh" "$attempt" "$repo" "$sha" > "$attempt/supervisor.log" 2>&1
