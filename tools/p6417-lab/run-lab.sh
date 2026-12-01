#!/usr/bin/env bash
set -euo pipefail
root=$(realpath "${1:?Informe um diretório de evidências e seu venv}")
repo=$(realpath "${2:?Informe o checkout limpo da candidata}")
expected_sha=${3:-a051ee41f49d1f330c9a03f1728c8290bede59b0}
[[ "$expected_sha" =~ ^[0-9a-f]{40}$ ]]
scripts=$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)
py=$root/venv/bin/python
mongo_name=${APOLLO_P6417_MONGO_NAME:-apollo-p6417-mongo}
mongo_pid=
export APOLLO_CASH_MODE=operator APOLLO_DEMO_MODE=true COOKIE_SECURE=true APOLLO_DISPOSABLE_TESTS=1
replica=${APOLLO_P6417_LAB_REPLICA:-p6417}
[[ "$replica" =~ ^[a-zA-Z0-9_]+$ ]]
export MONGO_URL="mongodb://127.0.0.1:18658/?replicaSet=$replica&directConnection=true"
export APOLLO_P6417_LAB_RUN_ID=${APOLLO_P6417_LAB_RUN_ID:-}
[[ "$APOLLO_P6417_LAB_RUN_ID" =~ ^[a-z0-9_]{0,24}$ ]]
export APOLLO_LOAD_PORT=18657 CORS_ORIGINS=https://127.0.0.1:18657
export APOLLO_TEST_CA_PATH=$root/tls/apollo-local-ca.crt
export SERVE_FRONTEND_DIR=$repo/frontend/dist
export APOLLO_MFA_KEY
APOLLO_MFA_KEY=$("$py" -c 'from cryptography.fernet import Fernet; print(Fernet.generate_key().decode())')
mkdir -p "$root/ensaio/evidence"
cd "$root/ensaio"
echo "$BASHPID" > "$root/supervisor.pid"
test "$(git -C "$repo" rev-parse HEAD)" = "$expected_sha"
test -z "$(git -C "$repo" status --porcelain --untracked-files=no)"
printf '%s\n' "$expected_sha" > "$root/ensaio/source-commit.txt"
"$py" "$repo/local-server/gerar-certificado.py" "$root/tls" 127.0.0.1
if [[ "${APOLLO_P6417_REUSE_MONGO:-0}" == 1 ]]; then
    test "$(docker inspect -f '{{.State.Running}}' "$mongo_name")" = true
    member=localhost:27017
elif [[ -x "$root/mongodb/bin/mongod" ]]; then
    mkdir -p "$root/mongo-data"
    ulimit -Sn 16384
    ulimit -c 0
    "$root/mongodb/bin/mongod" --fork --pidfilepath "$root/mongo-native.pid" --logpath "$root/mongo-native.log" --dbpath "$root/mongo-data" --port 18658 --bind_ip 127.0.0.1 --replSet "$replica" --oplogSize 128 --wiredTigerCacheSizeGB 0.75
    mongo_pid=$(cat "$root/mongo-native.pid")
    member=127.0.0.1:18658
else
    docker run -d --name "$mongo_name" --ulimit nofile=65536:65536 --cpus 1.5 --memory 3g -p 127.0.0.1:18658:27017 mongo:7.0 --replSet "$replica" --bind_ip_all --wiredTigerCacheSizeGB 0.75
    member=localhost:27017
fi
"$py" - "$member" "$replica" <<'MONGO'
import sys, time
from pymongo import MongoClient
from pymongo.errors import AutoReconnect, OperationFailure
client = MongoClient("mongodb://127.0.0.1:18658/?directConnection=true", serverSelectionTimeoutMS=2000)
for attempt in range(60):
    try:
        client.admin.command("ping")
        break
    except AutoReconnect:
        time.sleep(1)
else:
    raise SystemExit("MongoDB did not start")
try:
    client.admin.command("replSetInitiate", {"_id": sys.argv[2], "members": [{"_id": 0, "host": sys.argv[1]}]})
except OperationFailure as error:
    if error.code != 23:
        raise
for attempt in range(60):
    hello = client.admin.command("hello")
    if hello.get("isWritablePrimary") and hello.get("setName") == sys.argv[2]:
        break
    time.sleep(1)
else:
    raise SystemExit("MongoDB primary did not become ready")
MONGO
start_app() {
    (cd "$repo/backend" && exec "$py" -m uvicorn server:app --host 127.0.0.1 --port "$APOLLO_LOAD_PORT" --ssl-keyfile "$root/tls/server.key" --ssl-certfile "$root/tls/server.crt" --no-access-log) >> "backend-$DB_NAME.log" 2>&1 &
    app=$!
    curl --retry 40 --retry-connrefused --retry-delay 1 --max-time 5 --cacert "$APOLLO_TEST_CA_PATH" -fsS "$CORS_ORIGINS/api/health/ready" > "ready-$DB_NAME.json"
}
if [[ "${APOLLO_P6417_REUSE_MONGO:-0}" != 1 && "${APOLLO_P6417_ENDURANCE_ONLY:-0}" != 1 ]]; then
export DB_NAME=apollo_p40_browser_fictitious
"$py" "$repo/backend/p40_seed_ci.py"
start_app
cash_status=0
sed "s|/tmp/apollo-p41-tls/apollo-local-ca.crt|$APOLLO_TEST_CA_PATH|"     "$repo/tools/p45-two-cashiers.py" > p45-two-cashiers.py
"$py" p45-two-cashiers.py > conciliacao-caixas.log 2>&1 || cash_status=$?
echo "$cash_status" > conciliacao-caixas.exit
kill "$app"
wait "$app" || true
export DB_NAME=apollo_p40_browser_p6413_restaurant_p6417
export APOLLO_LAB_RESTART_SIGNAL_DIRECTORY=$PWD/restart
mkdir "$APOLLO_LAB_RESTART_SIGNAL_DIRECTORY"
"$py" "$repo/backend/p40_seed_ci.py"
start_app
"$py" "$repo/tools/p6413-restaurant-lab.py" > turno-restaurante.log 2>&1 &
turn=$!
while kill -0 "$turn" 2>/dev/null; do
    if [[ -f restart/restart ]]; then
        kill "$app"
        wait "$app" || true
        start_app
        touch restart/ready
        break
    fi
    sleep 1
done
turn_status=0
wait "$turn" || turn_status=$?
echo "$turn_status" > turno-restaurante.exit
kill "$app"
wait "$app" || true
fi
modes=(preflight endurance)
if [[ "${APOLLO_P6417_ENDURANCE_ONLY:-0}" == 1 ]]; then modes=(endurance); fi
if [[ "${APOLLO_P6417_PREFLIGHT_ONLY:-0}" == 1 ]]; then modes=(preflight); fi
for mode in "${modes[@]}"; do
    export DB_NAME=apollo_p40_browser_load_p6414_p6417_$mode
    if [[ -n "$APOLLO_P6417_LAB_RUN_ID" ]]; then DB_NAME+=_$APOLLO_P6417_LAB_RUN_ID; fi
    mkdir -p "$root/ensaio/$mode/evidence"
    cd "$root/ensaio/$mode"
    if [[ "$mode" == preflight ]]; then
        export APOLLO_P6417_PREFLIGHT_SECONDS=120
    else
        unset APOLLO_P6417_PREFLIGHT_SECONDS
    fi
    "$py" "$repo/backend/p40_seed_ci.py"
    start_app
    if [[ "$mode" == preflight && -f "$SERVE_FRONTEND_DIR/build-integrity.json" ]]; then
        SSL_CERT_FILE="$APOLLO_TEST_CA_PATH" "$py" "$repo/deploy/vps/verify-public-build.py" --origin "$CORS_ORIGINS" "$SERVE_FRONTEND_DIR/build-integrity.json" > integridade-loopback.log 2>&1 || true
        curl --cacert "$APOLLO_TEST_CA_PATH" -fsSD worker-headers.txt -o /dev/null "$CORS_ORIGINS/sw.js"
    fi
    monitor=
    workload=
    trap 'kill "$app" ${monitor:+"$monitor"} ${workload:+"$workload"} 2>/dev/null || true' EXIT
    "$py" -u "$scripts/mixed.py" > mixed.log 2>&1 &
    workload=$!
    next_sample=0
    while kill -0 "$workload" 2>/dev/null; do
        if [[ -f mixed-restart ]]; then
            rm mixed-restart
            date -u +%FT%TZ >> restarts.log
            kill "$app"
            wait "$app" || true
            start_app
            touch mixed-ready
        fi
        if (( SECONDS >= next_sample )); then
            next_sample=$((SECONDS+60))
            (
                date -u +%FT%TZ
                ps -p "$app" -C mongod -o pid,comm,pcpu,rss,etime
                if [[ -n "$mongo_pid" ]]; then
                    grep 'Max open files' "/proc/$mongo_pid/limits"
                    set -- /proc/"$mongo_pid"/fd/*
                    printf 'mongo_open_fds %s\n' "$#"
                else
                    docker exec "$mongo_name" sh -c 'grep "Max open files" /proc/1/limits; set -- /proc/1/fd/*; printf "mongo_open_fds %s\n" "$#"'
                fi
                free -k
                df -Pk "$PWD"
                cat /sys/fs/cgroup/memory.current /sys/fs/cgroup/memory.swap.current /sys/fs/cgroup/cpu.stat /sys/fs/cgroup/io.stat
                "$py" -c 'import json,os; from pymongo import MongoClient; s=MongoClient(os.environ["MONGO_URL"]).admin.command("serverStatus"); print(json.dumps({"connections":s["connections"],"queue":s["globalLock"]["currentQueue"],"write_conflicts":s["metrics"]["operation"]["writeConflicts"]}))'
            ) >> resources.log 2>&1 &
            monitor=$!
        fi
        sleep 1
    done
    status=0
    wait "$workload" || status=$?
    echo "$status" > mixed.exit
    kill "$app"
    wait "$app" || true
    trap - EXIT
    [[ "$status" == 0 ]] || exit "$status"
done
