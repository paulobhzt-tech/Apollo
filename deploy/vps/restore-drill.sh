#!/usr/bin/env bash
# Restore drill in an isolated, disposable MongoDB container. NEVER touches production.
# Usage: ./restore-drill.sh /var/backups/apollo-pdv/apollo-YYYYMMDDTHHMMSSZ.archive.gz
set -euo pipefail
if [[ $# -ne 1 ]]; then echo "Uso: $0 arquivo.archive.gz" >&2; exit 2; fi
database="${APOLLO_BACKUP_DATABASE:-apollo_pdv}"
[[ "$database" =~ ^[a-zA-Z0-9_-]+$ ]] || { echo "Nome de banco inválido" >&2; exit 2; }
archive="$(realpath "$1")"
[[ -f "$archive" && -s "$archive" ]] || { echo "Backup ausente ou vazio" >&2; exit 2; }
checksum="${archive}.sha256"
[[ -f "$checksum" ]] || { echo "Checksum ausente: $checksum" >&2; exit 2; }
(cd "$(dirname "$archive")" && sha256sum -c "$(basename "$checksum")")
gzip -t "$archive"
command -v docker >/dev/null || { echo "Docker nao instalado" >&2; exit 2; }
container="apollo-restore-drill-$$"
cleanup() { docker rm -fv "$container" >/dev/null 2>&1 || true; }
trap cleanup EXIT
# No published ports, no host volumes, no network. Mongo data is discarded on exit.
docker run -d --name "$container" --network none mongo:7.0 --bind_ip 127.0.0.1 >/dev/null
ready=0
for _ in $(seq 1 40); do
  if docker exec "$container" mongosh --quiet --eval 'db.adminCommand({ping:1}).ok' 2>/dev/null | grep -qx 1; then ready=1; break; fi
  sleep 1
done
[[ "$ready" -eq 1 ]] || { echo "Mongo isolado nao iniciou" >&2; exit 1; }
mode="${APOLLO_BACKUP_MODE:-database}"
case "$mode" in
  replica)
    target="$database"
    docker exec -i "$container" mongorestore --archive --gzip --oplogReplay --stopOnError < "$archive"
    ;;
  database)
    target=apollo_restore_drill
    docker exec -i "$container" mongorestore --archive --gzip --nsInclude="$database.*" \
      --nsFrom="$database.*" --nsTo="$target.*" --stopOnError < "$archive"
    ;;
  *) echo 'Modo de backup inválido' >&2; exit 2 ;;
esac
count="$(docker exec "$container" mongosh --quiet "$target" --eval 'db.getCollectionNames().length')"
[[ "$count" =~ ^[0-9]+$ ]] && [[ "$count" -gt 0 ]] || { echo "Restauracao sem colecoes" >&2; exit 1; }
if [[ -n "${APOLLO_FIXTURE_RUN:-}" ]]; then
  script_dir="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd)"
  docker exec -i -e APOLLO_FIXTURE_ACTION=verify -e APOLLO_FIXTURE_RUN -e APOLLO_FIXTURE_SLOT \
    "$container" mongosh --quiet "$target" --file /dev/stdin < "$script_dir/periodic-backup-fixture.js"
fi
if [[ "${APOLLO_VERIFY_SYNC_RECOVERY:-0}" == 1 ]]; then
  script_dir="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd)"
  docker exec -i -e APOLLO_RECOVERY_EXPECTED_SERVER=fictitious-cloud-server \
    -e "APOLLO_RECOVERY_ARCHIVE_SHA256=${APOLLO_RECOVERY_ARCHIVE_SHA256:?Informe o digest verificado}" \
    "$container" mongosh --quiet "$target" --file /dev/stdin < "$script_dir/mark-restored-sync.js" |
    grep -qx SYNC_RECOVERY_EPOCH_READY
  docker exec "$container" mongosh --quiet "$target" --eval '
    const installation = db.settings.findOne({_id:"sync_identity"});
    if (!installation || installation.server_id !== "fictitious-cloud-server") quit(2);
    if (db.orders.countDocuments({id:"fictitious-cloud-order", status:"pago", total:12}) !== 1) quit(3);
    if (!db.orders.getIndexes().some(i => i.name === "orders_id_unique" && i.unique && i.key.id === 1)) quit(8);
    if (db.sales.countDocuments({_id:"fixture", valueInCents:1200}) !== 1) quit(9);
    if (db.orders.countDocuments({id:"after-snapshot"}) !== 0) quit(6);
    const marker = db.settings.findOne({_id:"smart_sync_last_restore"});
    if (!marker || !marker.operation_ready || !marker.operation_epoch) quit(7);
    if (db.operation_receipts.countDocuments({reference:"cloud-fixture-reference", server_id:installation.server_id,
                                             epoch:marker.operation_epoch}) !== 1) quit(4);
    if (db.offline_table_receipts.countDocuments({_id:"fictitious-offline-receipt"}) !== 1) quit(5);
    print("SYNC_RECOVERY_PASS");
  ' | grep -qx SYNC_RECOVERY_PASS
fi
echo "RESTORE_DRILL_PASS: $count colecoes restauradas em Mongo isolado; producao intocada"
