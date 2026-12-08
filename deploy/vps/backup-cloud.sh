#!/usr/bin/env bash
# Run on the Docker host, with configuration from a protected EnvironmentFile.
set -euo pipefail
umask 077
script_dir="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd)"

: "${APOLLO_BACKUP_COMPOSE_FILE:?Informe o caminho absoluto do Compose}"
: "${APOLLO_BACKUP_PROJECT:?Informe o projeto Compose da instância}"
: "${APOLLO_BACKUP_STATE:?Informe o diretório privado de trabalho}"
: "${APOLLO_BACKUP_RECIPIENT:?Informe a chave pública age}"
: "${APOLLO_BACKUP_REMOTE:?Informe um remoto rclone com prefixo exclusivo}"
: "${RCLONE_CONFIG:?Informe o caminho da configuração privada do rclone}"
database="${APOLLO_BACKUP_DATABASE:-apollo_pdv}"
mode="${APOLLO_BACKUP_MODE:-database}"
[[ "$mode" == database || "$mode" == replica ]]
[[ "$database" =~ ^[a-zA-Z0-9_-]+$ ]]
[[ "$APOLLO_BACKUP_REMOTE" =~ ^[a-zA-Z0-9_-]+:[^[:space:]]+$ ]]
[[ -r "$RCLONE_CONFIG" ]]

compose=(docker compose -f "$APOLLO_BACKUP_COMPOSE_FILE" -p "$APOLLO_BACKUP_PROJECT")
mongo_container=""
if [[ -n "${APOLLO_BACKUP_EXPECTED_MONGO:-}" ]]; then
  mongo_container="$("${compose[@]}" ps -q mongo)"
  expected_container="$(docker inspect --type container --format '{{.Id}}' "$APOLLO_BACKUP_EXPECTED_MONGO")"
  if [[ -z "$mongo_container" || "$mongo_container" != "$expected_container" ]]; then
    echo 'O container Mongo do projeto não corresponde à origem de backup autorizada.' >&2
    exit 1
  fi
fi
mongo_exec=("${compose[@]}" exec -T mongo)
if [[ -n "$mongo_container" ]]; then
  mongo_exec=(docker exec -i "$mongo_container")
fi

mkdir -p "$APOLLO_BACKUP_STATE/status"
exec 9>"$APOLLO_BACKUP_STATE/run.lock"
if ! flock -n 9; then
  echo 'Backup em andamento. A execução concorrente foi ignorada.'
  exit 0
fi
work="$(mktemp -d "$APOLLO_BACKUP_STATE/backup.XXXXXXXX")"
report() { python3 "$script_dir/backup-cloud-state.py" "$APOLLO_BACKUP_STATE/status" "$@"; }
cleanup() {
  local result=$?
  rm -rf -- "$work"
  if (( result != 0 )) && [[ "${verified:-0}" == 0 ]]; then
    report failed || true
    echo 'Falha no backup externo do Apollo' >&2
  fi
}
trap cleanup EXIT
report running

name="apollo-$(date -u +%Y%m%dT%H%M%SZ)-${work##*.}.archive.gz.age"
archive="$work/$name"
destination="${APOLLO_BACKUP_REMOTE%/}/$name"
echo "Iniciando backup externo: $name"

"${mongo_exec[@]}" sh -ec '
  if [ "$2" = replica ]; then
    APOLLO_DUMP_DATABASE="$1" mongosh --quiet --authenticationDatabase admin \
      --username "$MONGO_INITDB_ROOT_USERNAME" --password "$MONGO_INITDB_ROOT_PASSWORD" --eval "
      const dbs = db.adminCommand({listDatabases:1,nameOnly:true}).databases
        .map(x => x.name).filter(x => ![\"admin\",\"config\",\"local\"].includes(x));
      if (!db.hello().isWritablePrimary || !db.hello().setName ||
          dbs.length !== 1 || dbs[0] !== process.env.APOLLO_DUMP_DATABASE) quit(1);
    " >&2
    set -- --oplog
  else
    set -- --db "$1"
  fi
  exec mongodump --authenticationDatabase admin --username "$MONGO_INITDB_ROOT_USERNAME" \
    --password "$MONGO_INITDB_ROOT_PASSWORD" "$@" --archive --gzip
' sh "$database" "$mode" | age --encrypt --recipient "$APOLLO_BACKUP_RECIPIENT" --output "$archive"
(cd "$work" && sha256sum "$name" > "$name.sha256")

# Only upload the manifest once the remote bytes match. Restore requires both files.
rclone copyto --immutable --retries 3 --low-level-retries 5 "$archive" "$destination"
expected="$(cut -d ' ' -f 1 "$archive.sha256")"
received="$(rclone cat --low-level-retries 5 "$destination" | sha256sum)"
[[ "${received%% *}" == "$expected" ]] || { echo 'SHA-256 remoto divergente' >&2; exit 1; }
rclone copyto --immutable --retries 3 --low-level-retries 5 "$archive.sha256" "$destination.sha256"
size="$(wc -c < "$archive")"
report verified "$name" "$size" "$expected"
verified=1
echo "Backup externo verificado: $name, $size bytes, SHA-256 $expected"

# Retention runs only after a new, verified pair is present.
if [[ "${APOLLO_BACKUP_PRUNE:-0}" == 1 ]]; then
  if ! python3 "$script_dir/prune-cloud-backups.py"; then
    echo 'A cópia está verificada, mas a retenção do destino requer revisão.' >&2
    exit 2
  fi
fi
