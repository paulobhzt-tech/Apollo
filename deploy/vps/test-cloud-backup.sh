#!/usr/bin/env bash
# Real Mongo dump, encrypted SFTP transfer and isolated restore with fictitious data.
set -euo pipefail
umask 077
scripts="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd)"
periodic=""
if (( $# )); then
  if [[ $# != 2 || ( "$1" != --periodic && "$1" != --periodic-smoke ) ]]; then
    echo "Uso: $0 [--periodic|--periodic-smoke DIRETORIO_NOVO]" >&2
    exit 2
  fi
  periodic="$1"
  git -C "$scripts" diff --quiet HEAD -- deploy/vps
  mkdir -- "$2"
  evidence="$(realpath -- "$2")"
  [[ "${APOLLO_TEST_BACKUP_MODE:-replica}" == replica ]]
fi
fixture="$(mktemp -d)"
export APOLLO_BACKUP_COMPOSE_FILE="$fixture/compose.yaml"
export APOLLO_BACKUP_PROJECT="apollo-cloud-drill-$$"
export APOLLO_BACKUP_DATABASE="apollo_cloud_fixture"
export APOLLO_BACKUP_MODE="${APOLLO_TEST_BACKUP_MODE:-replica}"
export APOLLO_BACKUP_STATE="$fixture/state"
export APOLLO_BACKUP_REMOTE="fixture:backups"
export APOLLO_BACKUP_IDENTITY="$fixture/recovery.key"
export RCLONE_CONFIG="$fixture/rclone.conf"
port="${APOLLO_TEST_SFTP_PORT:-20245}"
compose=(docker compose -p "$APOLLO_BACKUP_PROJECT" -f "$APOLLO_BACKUP_COMPOSE_FILE")
cleanup() {
  if [[ -n "${sftp_pid:-}" ]]; then kill "$sftp_pid" 2>/dev/null || true; fi
  "${compose[@]}" down --volumes >/dev/null 2>&1 || true
  rm -rf -- "$fixture"
}
trap cleanup EXIT
mkdir "$fixture/remote"
cat > "$APOLLO_BACKUP_COMPOSE_FILE" <<'YAML'
services:
  mongo:
    image: mongo:7.0
    ulimits:
      nofile: 16384
    entrypoint:
      - /bin/bash
      - -ec
      - |
        if [ "$$DRILL_MODE" = replica ]; then
          head -c 72 /dev/urandom | base64 > /tmp/apollo-repl-key
          chmod 400 /tmp/apollo-repl-key
          chown mongodb:mongodb /tmp/apollo-repl-key
          exec docker-entrypoint.sh mongod --replSet cloudlab --bind_ip_all --keyFile /tmp/apollo-repl-key
        fi
        exec docker-entrypoint.sh mongod
    environment:
      DRILL_MODE: ${APOLLO_BACKUP_MODE}
      MONGO_INITDB_ROOT_USERNAME: fixture
      MONGO_INITDB_ROOT_PASSWORD: fictitious-local-backup-acceptance
    tmpfs:
      - /data/db
      - /data/configdb
YAML

age-keygen -o "$APOLLO_BACKUP_IDENTITY"
APOLLO_BACKUP_RECIPIENT="$(age-keygen -y "$APOLLO_BACKUP_IDENTITY")"
export APOLLO_BACKUP_RECIPIENT
ssh-keygen -q -t ed25519 -N '' -f "$fixture/host"
read -r key_type host_key _ < "$fixture/host.pub"
printf '[127.0.0.1]:%s %s %s\n' "$port" "$key_type" "$host_key" > "$fixture/known_hosts"
ssh-keygen -q -t ed25519 -N '' -f "$fixture/client"
cat > "$RCLONE_CONFIG" <<CONFIG
[fixture]
type = sftp
host = 127.0.0.1
port = $port
user = fixture
key_file = $fixture/client
known_hosts_file = $fixture/known_hosts
disable_hashcheck = true
CONFIG
rclone serve sftp "$fixture/remote" --addr "127.0.0.1:$port" --key "$fixture/host" \
  --authorized-keys "$fixture/client.pub" > "$fixture/sftp.log" 2>&1 &
sftp_pid=$!
for _ in $(seq 1 20); do
  if rclone lsf fixture: >/dev/null 2>&1; then break; fi
  if ! kill -0 "$sftp_pid" 2>/dev/null; then cat "$fixture/sftp.log"; exit 1; fi
  sleep 1
done
rclone lsf fixture: >/dev/null

"${compose[@]}" up -d mongo
mongo_shell() {
  "${compose[@]}" exec -T mongo mongosh --quiet --authenticationDatabase admin \
    -u fixture -p fictitious-local-backup-acceptance "$@"
}
for _ in $(seq 1 30); do
  if mongo_shell --eval 'db.adminCommand({ping:1}).ok' 2>/dev/null | grep -qx 1; then break; fi
  sleep 1
done
if [[ "$APOLLO_BACKUP_MODE" == replica ]]; then
  mongo_shell --eval 'rs.initiate({_id:"cloudlab",members:[{_id:0,host:"127.0.0.1:27017"}]})'
  for _ in $(seq 1 30); do
    if mongo_shell --eval 'db.hello().isWritablePrimary' 2>/dev/null | grep -qx true; then break; fi
    sleep 1
  done
  mongo_shell --eval 'db.hello().isWritablePrimary' | grep -qx true
fi
if [[ -n "$periodic" ]]; then
  export APOLLO_BACKUP_EXPECTED_MONGO="$("${compose[@]}" ps -q mongo)"
  export APOLLO_FIXTURE_RUN="$(python3 -c 'import uuid; print(uuid.uuid4().hex)')"
  export APOLLO_RESTORE_STATUS_DIR="$APOLLO_BACKUP_STATE/status"
  export APOLLO_VERIFY_SYNC_RECOVERY=0
  export scripts evidence periodic
  # Optional preconfigured external destination. Local SFTP remains a lab-only rehearsal.
  if [[ -n "${APOLLO_PERIODIC_REMOTE:-}" ]]; then
    : "${APOLLO_PERIODIC_RCLONE_CONFIG:?Informe a configuração externa}"
    : "${APOLLO_PERIODIC_IDENTITY:?Informe a identidade de recuperação custodiada}"
    : "${APOLLO_PERIODIC_RECIPIENT:?Informe a chave pública correspondente}"
    [[ "$(age-keygen -y "$APOLLO_PERIODIC_IDENTITY")" == "$APOLLO_PERIODIC_RECIPIENT" ]]
    export RCLONE_CONFIG="$APOLLO_PERIODIC_RCLONE_CONFIG"
    export APOLLO_BACKUP_IDENTITY="$APOLLO_PERIODIC_IDENTITY"
    export APOLLO_BACKUP_RECIPIENT="$APOLLO_PERIODIC_RECIPIENT"
    export APOLLO_BACKUP_REMOTE="${APOLLO_PERIODIC_REMOTE%/}/$APOLLO_FIXTURE_RUN"
  fi
  export APOLLO_BACKUP_PRUNE=0
  printf 'commit=%s\ncontainer=%s\ndatabase=%s\nmongo=%s\nimage=%s\nrun=%s\ntransfer=%s\n' \
    "$(git -C "$scripts" rev-parse HEAD)" "$APOLLO_BACKUP_EXPECTED_MONGO" "$APOLLO_BACKUP_DATABASE" \
    "$(mongo_shell --eval 'db.version()')" \
    "$(docker inspect --format '{{.Image}}' "$APOLLO_BACKUP_EXPECTED_MONGO")" "$APOLLO_FIXTURE_RUN" \
    "$(if [[ -n "${APOLLO_PERIODIC_REMOTE:-}" ]]; then echo external; else echo local-sftp; fi)" \
    > "$evidence/source.txt"

  fixture_action() {
    docker exec -i -e "APOLLO_FIXTURE_ACTION=$1" -e APOLLO_FIXTURE_RUN -e APOLLO_FIXTURE_SLOT \
      "$APOLLO_BACKUP_EXPECTED_MONGO" mongosh --quiet --authenticationDatabase admin \
      -u fixture -p fictitious-local-backup-acceptance "$APOLLO_BACKUP_DATABASE" --file /dev/stdin \
      < "$scripts/periodic-backup-fixture.js"
  }
  export APOLLO_FIXTURE_SLOT=1
  fixture_action write
  fixture_action verify > "$evidence/baseline.json"
  periodic_capture() {
    set -euo pipefail
    export APOLLO_FIXTURE_SLOT="$1"
    if [[ "$APOLLO_FIXTURE_SLOT" != 1 ]]; then fixture_action write; fi
    fixture_action verify
    bash "$scripts/backup-cloud.sh"
    local name
    name="$(python3 - "$APOLLO_BACKUP_STATE/status/status.json" <<'PYTHON'
import json
import sys
from pathlib import Path

entry = json.loads(Path(sys.argv[1]).read_text())[0]
if entry["status"] != "verified":
    raise SystemExit("Capture was not verified")
print(entry["name"])
PYTHON
)"
    bash "$scripts/restore-cloud-drill.sh" "$name"
    cp -- "$APOLLO_RESTORE_STATUS_DIR/restore.json" "$evidence/$APOLLO_FIXTURE_SLOT.restore.json"
    if [[ "$periodic" == --periodic-smoke ]]; then
      # The same valid ciphertext must fail for a different operational window.
      local rejection="$evidence/stale-archive.log"
      if APOLLO_FIXTURE_SLOT=2 bash "$scripts/restore-cloud-drill.sh" "$name" > "$rejection" 2>&1; then
        echo "Restauração aceitou uma janela anterior" >&2
        return 1
      fi
      grep -Fq "Restored documents differ in backup_fixture_windows" "$rejection"
      cmp -- "$APOLLO_RESTORE_STATUS_DIR/restore.json" "$evidence/$APOLLO_FIXTURE_SLOT.restore.json"
    fi
  }
  export -f fixture_action periodic_capture
  python3 "$scripts/periodic-backup-schedule.py" "$evidence" "$periodic"
  exit
fi
mongo_shell "$APOLLO_BACKUP_DATABASE" \
  --eval 'if (!db.sales.insertOne({_id:"fixture", valueInCents:1200}).acknowledged) quit(1)'
baseline="$(date +%s)"
mongo_shell "$APOLLO_BACKUP_DATABASE" --eval '
  db.settings.insertOne({_id:"sync_identity",server_id:"fictitious-cloud-server"});
  db.orders.createIndex({id:1}, {unique:true, name:"orders_id_unique"});
  db.orders.insertOne({id:"fictitious-cloud-order",status:"pago",total:12});
  db.operation_receipts.insertOne({reference:"cloud-fixture-reference",server_id:"fictitious-cloud-server"});
  db.offline_table_receipts.insertOne({_id:"fictitious-offline-receipt",order_id:"fictitious-cloud-order"});
'
# The guard must reject an unexpected source before creating any remote object.
if APOLLO_BACKUP_EXPECTED_MONGO=apollo-invalid-guard-"$$" bash "$scripts/backup-cloud.sh"; then
  echo 'Guard aceitou container inesperado' >&2
  exit 1
fi
[[ -z "$(rclone lsf "$APOLLO_BACKUP_REMOTE" 2>/dev/null || true)" ]]
export APOLLO_BACKUP_EXPECTED_MONGO="$("${compose[@]}" ps -q mongo)"
bash "$scripts/backup-cloud.sh"
# A later write is intentionally beyond this snapshot, to measure the achieved RPO.
mongo_shell "$APOLLO_BACKUP_DATABASE" --eval 'db.orders.insertOne({id:"after-snapshot"})'
loss="$(date +%s)"
python3 - "$APOLLO_BACKUP_STATE/status/status.json" <<'PYTHON'
import json
import sys

with open(sys.argv[1]) as source:
    status = json.load(source)
assert len(status) == 1 and status[0]["status"] == "verified", status
assert status[0]["size_bytes"] > 0 and len(status[0]["sha256"]) == 64, status
PYTHON
# Remove the source before the restore, so any subsequent data came from SFTP.
"${compose[@]}" down --volumes
shopt -s nullglob
manifests=("$fixture/remote/backups/"*.sha256)
[[ "${#manifests[@]}" -eq 1 ]]
manifest="${manifests[0]}"
name="$(basename "${manifest%.sha256}")"
export APOLLO_VERIFY_SYNC_RECOVERY=1
export APOLLO_RESTORE_STATUS_DIR="$APOLLO_BACKUP_STATE/status"
bash "$scripts/restore-cloud-drill.sh" "$name"
test -s "$APOLLO_RESTORE_STATUS_DIR/restore.json"
python3 - "$APOLLO_RESTORE_STATUS_DIR/restore.json" "$((loss - baseline))" <<'PYTHON'
import json
import sys

with open(sys.argv[1]) as source:
    restored = json.load(source)
assert restored["duration_seconds"] <= 900, restored
print(json.dumps({"rto_seconds": restored["duration_seconds"], "rpo_seconds": int(sys.argv[2]),
                  "sha256": restored["sha256"]}))
PYTHON
cp "$APOLLO_RESTORE_STATUS_DIR/restore.json" "$fixture/verified-restore.json"
# Refuse a changed host identity without touching the verified archive or its manifest.
before="$(sha256sum "$fixture/remote/backups/$name" "$manifest")"
read -r wrong_type wrong_key _ < "$fixture/client.pub"
printf '[127.0.0.1]:%s %s %s\n' "$port" "$wrong_type" "$wrong_key" > "$fixture/wrong_known_hosts"
if rclone cat --contimeout 5s --timeout 5s --retries 1 --low-level-retries 1 \
    --sftp-known-hosts-file "$fixture/wrong_known_hosts" "$APOLLO_BACKUP_REMOTE/$name" > /dev/null; then
  echo 'Servidor SFTP com chave divergente foi aceito' >&2
  exit 1
fi
[[ "$(sha256sum "$fixture/remote/backups/$name" "$manifest")" == "$before" ]]
rclone cat "$APOLLO_BACKUP_REMOTE/$name" | sha256sum | grep -F "$(cut -d ' ' -f 1 "$manifest")"
flip_byte() {
  python3 - "$fixture/remote/backups/$name" <<'PYTHON'
import sys
with open(sys.argv[1], "r+b") as archive:
    archive.seek(-1, 2)
    byte = archive.read(1)
    archive.seek(-1, 2)
    archive.write(bytes([byte[0] ^ 1]))
PYTHON
}
flip_byte
if bash "$scripts/restore-cloud-drill.sh" "$name"; then
  echo 'Restauração aceitou arquivo corrompido' >&2
  exit 1
fi
cmp "$fixture/verified-restore.json" "$APOLLO_RESTORE_STATUS_DIR/restore.json"
flip_byte
# Retain the latest two verified-format pairs, even if both are outside the age window.
directory="$fixture/remote/backups"
names=(apollo-20000101T000000Z-aaaa1111.archive.gz.age apollo-20000102T000000Z-bbbb2222.archive.gz.age
       apollo-20000103T000000Z-cccc3333.archive.gz.age)
for expired in "${names[@]}"; do
  rclone copyto "$fixture/verified-restore.json" "$APOLLO_BACKUP_REMOTE/$expired"
  rclone copyto "$fixture/verified-restore.json" "$APOLLO_BACKUP_REMOTE/$expired.sha256"
done
rclone copyto "$fixture/verified-restore.json" "$APOLLO_BACKUP_REMOTE/unrelated"
APOLLO_BACKUP_KEEP_DAYS=1 APOLLO_BACKUP_KEEP_MINIMUM=2 python3 "$scripts/prune-cloud-backups.py"
[[ ! -e "$directory/${names[0]}" && ! -e "$directory/${names[0]}.sha256" ]]
[[ ! -e "$directory/${names[1]}" && ! -e "$directory/${names[1]}.sha256" ]]
[[ -e "$directory/${names[2]}" && -e "$directory/${names[2]}.sha256" && -e "$directory/unrelated" ]]
echo 'BACKUP_SFTP_DRILL_PASS'
