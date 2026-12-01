#!/usr/bin/env bash
set -euo pipefail
umask 077
app=apollo-p64-21-teste-seguro
mongo=apollo-p64-21-mongo
db=apollo_p6421_teste
output=$(realpath -e -- "${1:?Informe um diretório privado existente}")
mongo_config=${2:?Informe o caminho do arquivo seguro de configuração mongodump dentro do contêiner experimental}
[[ "$mongo_config" == /* ]]
test "$(stat -c %a "$output")" = 700
test "$(docker inspect --format '{{.State.Running}}' "$app")" = true
test "$(docker inspect --format '{{.State.Running}}' "$mongo")" = true
docker inspect --format '{{range .Config.Env}}{{println .}}{{end}}' "$app" | grep -Fxq "DB_NAME=$db"
test "$(docker port "$app" | awk '{ print $NF }')" = "127.0.0.1:18221"
snapshot=$(mktemp -d "$output/checkpoint-p6423.XXXXXXXX")
docker inspect --format '{{.Image}}' "$app" > "$snapshot/imagem-anterior.txt"
docker inspect --format '{{range $network, $config := .NetworkSettings.Networks}}{{println $network}}{{end}}' "$app" > "$snapshot/redes-aplicacao.txt"
docker inspect --format '{{range $network, $config := .NetworkSettings.Networks}}{{println $network}}{{end}}' "$mongo" > "$snapshot/redes-mongo.txt"
curl --max-time 5 -fsS http://127.0.0.1:18221/build-integrity.json > "$snapshot/manifesto-anterior.json"
docker exec "$mongo" mongodump --config "$mongo_config" --db "$db" --archive --gzip > "$snapshot/banco.archive.gz" 2> "$snapshot/mongodump.log"
gzip -t "$snapshot/banco.archive.gz"
(cd "$snapshot" && sha256sum banco.archive.gz imagem-anterior.txt manifesto-anterior.json redes-aplicacao.txt redes-mongo.txt > SHA256SUMS)
printf '%s\n' "$snapshot"
