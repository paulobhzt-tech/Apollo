# Laboratório P64.31 na VPS HostGator

A VPS aguarda acesso autorizado, inventário e validação de capacidade. Use uma sessão SSH administrativa autorizada para os comandos de inventário e implantação. A carga de oito horas deve rodar em outro ambiente. O pacote P64.30 e o procedimento da P64.29 servem como referência. Use o pacote da candidata P64.31 congelada para implantação. [Pacote Docker P64.30](https://github.com/paulobhzt-tech/Apollo/actions/runs/46983985909/artifacts/15660743650) · [Runbook P64.29](../p64-29/VPS-HOMOLOGACAO.md)

## 1. Identidade e pré-verificação

No checkout experimental no host, ajuste os caminhos para o pacote extraído e o diretório privado dedicado ao laboratório. Execute somente as etapas que passaram na verificação anterior. Mantenha evidências em armazenamento privado.

```bash
set -euo pipefail
umask 077
project=apollo-p6431-lab
lab_port=18031
lab_env=/caminho/privado/apollo-p6431/lab.env
package=/caminho/privado/apollo-p6431/pacote
sha="$(git rev-parse HEAD)"
test "$(tr -d '\r\n' < "$package/source-commit.txt")" = "$sha"
(cd "$package" && sha256sum -c SHA256SUMS.txt)
bash deploy/vps/audit-homologation-host.sh
nproc
uptime
free -h
swapon --show
df -hP / /var
docker compose version
docker compose ls
docker network ls
docker volume ls
docker system df
systemctl list-timers --all apollo-cloud-backup.timer
test -z "$(ss -H -lnt "sport = :$lab_port")"
```

Revise CPU, RAM, swap, disco, serviços comerciais, rede, volumes, listeners, firewall existente, Apache e evidência recente do backup por canal autorizado. Reserve capacidade para os limites de contêiner, o sistema e os serviços comerciais. Suspenda o plano se capacidade, política de acesso ou isolamento estiverem pendentes. Para uma primeira instalação, confirme que o projeto, a rede e o volume abaixo ainda não existem.

```bash
test -z "$(docker ps -aq --filter label=com.docker.compose.project="$project")"
test -z "$(docker network ls -q --filter label=com.docker.compose.project="$project")"
test -z "$(docker volume ls -q --filter label=com.docker.compose.project="$project")"
```

## 2. Configuração e plano privado

Crie o arquivo `lab.env` com modo 0600. Use `APOLLO_LOOPBACK_PORT=18031`, uma origem HTTPS privada autorizada e valores exclusivos do laboratório para `APOLLO_MONGO_USER`, `APOLLO_MONGO_PASSWORD`, `APOLLO_MONGO_KEY_FILE`, `APOLLO_MFA_KEY` e `APOLLO_WEBHOOK_CRON_SECRET`. `APOLLO_MONGO_URL` deve apontar para `mongo:27017`, com `replicaSet=apollo`, `authSource=admin` e credenciais escapadas na URI. A chave de réplica montada precisa estar protegida e legível pelo processo do MongoDB. Configure a origem em `APOLLO_HTTPS_ORIGIN` e o SHA completo da candidata em `APOLLO_HOMOLOGATION_SHA`.

Defina `APOLLO_IMAGE` e `APOLLO_MONGO_IMAGE` por digest `repositório@sha256:…` em registro autorizado. Publique as imagens fora da VPS compartilhada e não implante a partir de uma tag mutável. Se só houver pacote de arquivo e faltar digest de registro autorizado, mantenha a implantação pendente. Verifique o plano com o perfil de laboratório herdado e o nome de banco fictício P64.31.

```bash
test -r "$lab_env"
test "$(stat -c %a "$lab_env")" = 600
override="$(dirname "$lab_env")/compose.p6431.override.yaml"
cat > "$override" <<'YAML'
services:
  apollo:
    environment:
      DB_NAME: apollo_demo_p6431
YAML
compose_args=(docker compose -p "$project" -f deploy/vps/compose.p6413-lab.yaml -f deploy/vps/compose.p6429-lab.yaml -f "$override")
compose=("${compose_args[@]}" --env-file "$lab_env")
"${compose[@]}" config --quiet
"${compose[@]}" config --format json |
  python3 -c '
import json, re, sys
from urllib.parse import urlsplit, parse_qs
plan = json.load(sys.stdin)
services = plan["services"]
apollo, mongo = services["apollo"], services["mongo"]
assert plan["name"] == "apollo-p6431-lab"
assert plan["networks"]["private"]["internal"]
assert not plan["networks"]["private"].get("external")
assert not plan["volumes"]["mongo_data"].get("external")
for svc in (apollo, mongo):
    assert re.fullmatch(r"[^\s@]+@sha256:[a-f0-9]{64}", svc["image"])
    assert svc["mem_limit"] <= 512 * 1024 * 1024
    assert float(svc["cpus"]) <= 0.5
assert not mongo.get("ports")
ports = apollo["ports"]
assert len(ports) == 1 and ports[0]["host_ip"] == "127.0.0.1"
assert int(ports[0]["published"]) == int(sys.argv[1])
env = apollo["environment"]
assert env["DB_NAME"] == "apollo_demo_p6431"
assert env["APOLLO_DEMO_MODE"] == "true"
assert env["APOLLO_HOMOLOGATION_SHA"] == sys.argv[2]
uri = urlsplit(env["MONGO_URL"])
assert uri.hostname == "mongo" and uri.port == 27017 and uri.username and uri.password
assert parse_qs(uri.query)["replicaSet"] == ["apollo"]
assert parse_qs(uri.query)["authSource"] == ["admin"]
print("Plano de laboratório isolado conferido.")
' "$lab_port" "$sha"
"${compose[@]}" pull
apollo_image="$("${compose[@]}" config --format json |
  python3 -c 'import json,sys; print(json.load(sys.stdin)["services"]["apollo"]["image"])')"
test "$(docker image inspect --format '{{.Id}}' "$apollo_image")" = "$(tr -d '\r\n' < "$package/docker-image-id.txt")"
```

## 3. Inicialização e verificação

Na primeira instalação, inicialize a réplica exclusiva e aguarde o Apollo. Preserve em arquivo privado o estado anterior, manifestos das imagens e arquivos Compose. Em atualização de laboratório já existente, também preserve o backup validado e os arquivos de configuração da versão anterior. A inicialização da réplica aplica-se somente à primeira instalação.

```bash
"${compose[@]}" up -d mongo
"${compose[@]}" exec -T mongo sh -ec '
  for attempt in $(seq 1 30); do
    if mongosh --quiet --authenticationDatabase admin -u "$MONGO_INITDB_ROOT_USERNAME" -p "$MONGO_INITDB_ROOT_PASSWORD" --eval "db.hello().ok" | grep -qx 1; then
      break
    fi
    sleep 2
  done
  mongosh --quiet --authenticationDatabase admin -u "$MONGO_INITDB_ROOT_USERNAME" -p "$MONGO_INITDB_ROOT_PASSWORD" --eval '"'"'
    const result = rs.initiate({_id:"apollo",members:[{_id:0,host:"mongo:27017"}]});
    if (!result.ok) quit(1);
  '"'"'
'
"${compose[@]}" up -d --wait --wait-timeout 180 apollo
"${compose[@]}" ps
ss -H -lnt "sport = :$lab_port"
curl --fail --silent --show-error "http://127.0.0.1:$lab_port/api/health/live"
curl --fail --silent --show-error "http://127.0.0.1:$lab_port/api/health/ready"
curl --fail --silent --show-error "http://127.0.0.1:$lab_port/build-integrity.json" |
  python3 -c 'import json,sys; assert json.load(sys.stdin)["commit"] == sys.argv[1]' "$sha"
```

Confirme que o listener continua exclusivo de loopback. Use túnel SSH aprovado para inspeção local e apenas o acesso privado HTTPS autorizado para login e operação. Não modifique virtual hosts comerciais ou regras de firewall. Registre saúde, SHA, limites, rede, volume e uma transação fictícia. Depois verifique novamente CPU, memória, disco e processos.

## 4. Retorno

Para uma primeira instalação que falhou, execute `"${compose[@]}" stop apollo mongo` e confira ausência do listener. Preserve volumes, logs e artefatos. Para retornar após atualizar um laboratório já versionado, verifique compatibilidade do banco e restaure a configuração anterior com as mesmas referências de projeto e os digests preservados.

```bash
previous_env=/caminho/privado/apollo-p6431/versao-anterior.env
previous_sha='<SHA anterior completo>'
test -r "$previous_env"
rollback=("${compose_args[@]}" --env-file "$previous_env")
"${rollback[@]}" config --quiet
"${rollback[@]}" up -d --no-deps --wait --wait-timeout 180 apollo
curl --fail --silent --show-error "http://127.0.0.1:$lab_port/api/health/ready"
curl --fail --silent --show-error "http://127.0.0.1:$lab_port/build-integrity.json" |
  python3 -c 'import json,sys; assert json.load(sys.stdin)["commit"] == sys.argv[1]' "$previous_sha"
```

Se o banco exigir restauração para compatibilidade, mantenha o laboratório interrompido e valide a cópia anterior em volume separado antes de qualquer troca. Em qualquer retorno, confira o SHA, saúde e dados fictícios, e registre a evidência no cenário **Recuperação**.
