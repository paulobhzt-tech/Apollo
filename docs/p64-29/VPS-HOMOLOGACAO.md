# VPS HostGator experimental

O perfil P64.29 foi validado por `docker compose config --quiet` com dados fictícios. A VPS não foi acessada. Gere a imagem fora da VPS e utilize o digest publicado no laboratório. Execute no checkout do SHA a homologar.

```bash
sha="$(git rev-parse HEAD)"
docker build --build-arg APOLLO_SOURCE_COMMIT="$sha" -t "apollo-p6429:$sha" .
docker run --rm --entrypoint python "apollo-p6429:$sha" -c 'import json,sys; manifest=json.load(open("/app/web/build-integrity.json")); assert manifest["commit"] == sys.argv[1]' "$sha"
docker image inspect --format '{{.Id}}' "apollo-p6429:$sha"
docker save "apollo-p6429:$sha" | gzip > "apollo-p6429-$sha.tar.gz"
sha256sum "apollo-p6429-$sha.tar.gz" > "apollo-p6429-$sha.tar.gz.sha256"
```

No console experimental autorizado, confira dependências, listeners, redes, dados e folga de recursos antes de iniciar. Reserve pelo menos 1 GiB para os dois limites de contêiner e folga adicional para o host. O pacote e o manifesto devem ser verificados antes de qualquer importação.

```bash
bash deploy/vps/audit-homologation-host.sh
docker compose version
docker volume ls --filter label=com.docker.compose.project=apollo-p6429-lab
docker compose ls
sha256sum -c "apollo-p6429-$sha.tar.gz.sha256"
```

Prepare um arquivo de ambiente privado com permissões 0600. Use valores exclusivos do laboratório para as variáveis exigidas nos dois arquivos Compose. Use `mongo:27017` na URI, com `replicaSet=apollo` e `authSource=admin`. Valide o digest do MongoDB, o digest ou ID imutável do Apollo, o SHA do manifesto e uma porta livre em loopback. A chave de réplica montada deve ser legível pelo usuário do MongoDB e ficar protegida. Preserve uma cópia do manifesto, do arquivo de ambiente e do backup do laboratório para rollback.

```bash
lab_env=/caminho/privado/lab.env
lab_port=18029
test -r "$lab_env"
test -z "$(ss -H -lnt "sport = :$lab_port")"
compose=(docker compose -p apollo-p6429-lab --env-file "$lab_env" -f deploy/vps/compose.p6413-lab.yaml -f deploy/vps/compose.p6429-lab.yaml)
"${compose[@]}" config --quiet
"${compose[@]}" up -d mongo
"${compose[@]}" exec -T mongo sh -ec 'mongosh --quiet --authenticationDatabase admin -u "$MONGO_INITDB_ROOT_USERNAME" -p "$MONGO_INITDB_ROOT_PASSWORD" --eval '"'"'rs.initiate({_id:"apollo",members:[{_id:0,host:"mongo:27017"}]})'"'"''
"${compose[@]}" up -d --wait apollo
"${compose[@]}" ps
curl --fail --silent "http://127.0.0.1:$lab_port/api/health/ready"
curl --fail --silent "http://127.0.0.1:$lab_port/build-integrity.json" |
  python3 -c 'import json,sys; assert json.load(sys.stdin)["commit"] == sys.argv[1]' "$sha"
```

Persista o inventário, o resultado de readiness, o SHA servido e a operação fictícia verificada. Para o rollback em um laboratório já versionado e com dados compatíveis, repita `config --quiet` com o arquivo de ambiente preservado e use `up -d --no-deps --wait apollo` nesse mesmo projeto. Confirme novamente readiness e o SHA anterior. Se houver migração incompatível, restaure o backup em volume descartável e valide antes de qualquer troca.
