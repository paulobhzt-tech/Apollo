# Teste contínuo de oito horas

O executor registra SHA, duração monotônica, carga HTTP, dois caixas, reenvios, estoque e reinício controlado da API. O pré-teste de 120 segundos tem evidência separada. O ensaio de 28.800 segundos precisa de máquina autorizada, dedicada ao teste, disponível por mais de oito horas. Seu resultado exige `mixed.exit` igual a zero e `mixed-result.json` com duração de pelo menos 28.800 segundos. São necessários testes adicionais das falhas físicas, KDS, cliente mobile e os ciclos do destino externo.

Execução reproduzível em Linux descartável com Node 22, Python 3.11 e Docker, a partir da raiz de um checkout limpo da revisão de código:

```bash
set -euo pipefail
sha=f15637c36b94d0f4fe3354ab91881386229b65d8
test "$(git rev-parse HEAD)" = "$sha"
umask 077
lab=$(mktemp -d "${TMPDIR:-/tmp}/apollo-p6419.XXXXXXXX")
python3 -m venv "$lab/venv"
"$lab/venv/bin/pip" install -r backend/requirements.txt --extra-index-url https://d33sy5i8bnduwe.cloudfront.net/simple/
npm --prefix frontend ci --legacy-peer-deps --no-audit --no-fund
APOLLO_SOURCE_COMMIT="$sha" npm --prefix frontend run build
export APOLLO_P6417_MONGO_NAME="apollo-p6419-$(basename "$lab")"
bash tools/p6417-lab/run-lab.sh "$lab" "$PWD" "$sha" | tee "$lab/supervisor.log"
```

O executor usa loopback nas portas 18657 e 18658. Use espaço privado para logs e fixtures e confira as portas antes de executar. Os resultados ficam em `$lab/ensaio/endurance`.
