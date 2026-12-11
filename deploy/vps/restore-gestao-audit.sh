#!/usr/bin/env bash
# Verify a real Gestão archive on its custodian host. Output only sanitized metrics.
set -euo pipefail
umask 077

snapshot="${1:-}"
image="${2:-}"
[[ $# == 2 && "$snapshot" =~ ^apollo-criptografado:gestao-p64383/(automatico|manual)/([0-9]{8}T[0-9]{6}Z)-[a-zA-Z0-9]+$ ]] || {
  echo 'Informe uma captura versionada de Gestão e uma imagem Mongo local por ID.' >&2
  exit 2
}
captured="${BASH_REMATCH[2]}"
[[ "$image" =~ ^sha256:[a-f0-9]{64}$ ]] || { echo "ID de imagem inválido." >&2; exit 2; }
docker image inspect "$image" >/dev/null
work="$(mktemp -d)"
container=
cleanup() {
  if [[ -n "$container" ]]; then docker rm -fv "$container" >/dev/null; fi
  rm -rf -- "$work"
}
trap cleanup EXIT

rclone copyto --retries 3 --log-level ERROR "$snapshot/SHA256SUMS" "$work/SHA256SUMS"
rclone copyto --retries 3 --log-level ERROR "$snapshot/apollo.archive.gz" "$work/apollo.archive.gz"
expected="$(cat "$work/SHA256SUMS")"
actual="$(cd "$work" && sha256sum apollo.archive.gz)"
[[ "$actual" == "$expected" ]] || { echo 'O SHA-256 não corresponde ao manifesto remoto.' >&2; exit 1; }
gzip -t "$work/apollo.archive.gz"

container="$(docker run -d --pull never --network none --memory 768m --cpus 1 \
  --label apollo.purpose=restore-gestao-audit "$image" mongod --bind_ip 127.0.0.1)"
ready=0
for _ in $(seq 1 40); do
  if docker exec "$container" mongosh --quiet --eval 'quit(db.adminCommand({ping:1}).ok ? 0 : 1)' >/dev/null 2>&1; then
    ready=1
    break
  fi
  sleep 1
done
[[ "$ready" == 1 ]] || { echo 'MongoDB isolado não ficou pronto.' >&2; exit 1; }

if ! docker exec -i "$container" mongorestore --archive --gzip --oplogReplay --stopOnError \
  < "$work/apollo.archive.gz" > "$work/mongorestore.log" 2>&1; then
  echo 'Restauração isolada falhou. Consulte o resultado do serviço sem divulgar o conteúdo da cópia.' >&2
  exit 1
fi
printf 'captura_utc=%s sha256=%s\n' "$captured" "${actual%% *}"
docker exec -i "$container" mongosh --quiet apollo_gestao --file /dev/stdin <<'MONGO'
const collections = db.getCollectionInfos({ type: "collection" });
const expected = ["products", "categories", "tables", "settings", "employees"];
if (!expected.every(name => collections.some(collection => collection.name === name))) quit(2);
let documents = 0;
let indexes = 0;
const categories = {};
for (const { name } of collections) {
  const result = db.runCommand({ validate: name });
  if (!result.ok || !result.valid) quit(3);
  const collection = db.getCollection(name);
  const count = collection.countDocuments({});
  documents += count;
  indexes += collection.getIndexes().length;
  if (expected.includes(name)) categories[name] = count;
}
const productsWithNumericPrice = db.products.countDocuments({ price: { $type: "number" } });
print(JSON.stringify({
  database: db.getName(), collections: collections.length, documents, indexes, categories,
  productsWithNumericPrice,
}));
MONGO
