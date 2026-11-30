#!/usr/bin/env bash
set -euo pipefail

repo=$(cd "$(dirname "$0")/.." && pwd)
output=$(realpath -m "${1:?Informe o diretório de evidências}")
rounds=${APOLLO_LOAD_ROUNDS:-3}
port=${APOLLO_LOAD_PORT:-18657}
: "${MONGO_URL:?Informe a réplica descartável em loopback}"
[[ "$MONGO_URL" =~ ^mongodb://127\.0\.0\.1:[0-9]+/\?replicaSet=[A-Za-z0-9_-]+(\&directConnection=true)?$ ]]
[[ "$rounds" =~ ^[1-5]$ && "$port" =~ ^[0-9]{5}$ ]]
python_cmd=${APOLLO_TEST_PYTHON:-python}
fixture=$(mktemp -d)
trap 'rm -rf "$fixture"' EXIT
export APOLLO_LOAD_PORT="$port" APOLLO_CASH_MODE=operator APOLLO_DEMO_MODE=true COOKIE_SECURE=true
export CORS_ORIGINS="https://127.0.0.1:$port" APOLLO_TEST_CA_PATH="$fixture/apollo-local-ca.crt" APOLLO_LOAD_DURABILITY_SECONDS=0
export APOLLO_MFA_KEY
APOLLO_MFA_KEY=$("$python_cmd" -c 'from cryptography.fernet import Fernet; print(Fernet.generate_key().decode())')
"$python_cmd" "$repo/local-server/gerar-certificado.py" "$fixture" 127.0.0.1
suffix=$("$python_cmd" -c 'from uuid import uuid4; print(uuid4().hex[:12])')

run_round() (
    export DB_NAME="apollo_p40_browser_load_p6414_$suffix$1"
    mkdir -p "$output/rodada-$1/evidence"
    cd "$output/rodada-$1"
    "$python_cmd" "$repo/backend/p40_seed_ci.py" || return 1
    (
        cd "$repo/backend"
        exec "$python_cmd" -m uvicorn server:app --host 127.0.0.1 --port "$port" \
            --ssl-keyfile "$fixture/server.key" --ssl-certfile "$fixture/server.crt"
    ) > backend.log 2>&1 &
    server=$!
    monitor=
    trap 'kill "$server" ${monitor:+"$monitor"} 2>/dev/null || true; wait "$server" 2>/dev/null || true' EXIT
    curl --retry 12 --retry-connrefused --retry-delay 1 --max-time 5 --cacert "$APOLLO_TEST_CA_PATH" \
        -fsS "$CORS_ORIGINS/api/health/ready" > readiness.json || return 1
    (
        while kill -0 "$server" 2>/dev/null; do
            date -u +%FT%TZ
            ps -p "$server" -o pid,pcpu,rss,etime
            sleep 10
        done
    ) > resources.log &
    monitor=$!
    "$python_cmd" "$repo/tools/p45-load.py" 2>&1 | tee load.log
)

status=0
for ((round=1; round<=rounds; round++)); do
    run_round "$round" || status=1
done
exit "$status"
