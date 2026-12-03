# Ensaio persistente P64.32

O ensaio de oito horas ainda depende de um computador autorizado e persistente. A execução curta `-Smoke` valida o mecanismo em um único ciclo e emite `smoke_passed`.

No Windows 11, use Git, PowerShell e Docker Desktop com contêineres Linux, quatro CPUs, 6 GiB de RAM para o Docker e ao menos 20 GiB livres nos volumes de evidências e dados do Docker. Mantenha o computador ligado, sem suspensão, durante o ensaio. Use checkout limpo da branch experimental. Baixe o pacote Docker, valide os manifestos e carregue a imagem em laboratório.

```powershell
$sha = (git rev-parse HEAD).Trim()
$package = 'D:\Apollo-Lab\pacote'
$evidence = 'D:\Apollo-Lab\evidencias'
$dockerData = 'D:\DockerDesktop'
New-Item -ItemType Directory -Force $evidence
Get-Content (Join-Path $package 'SHA256SUMS.txt') | ForEach-Object {
    if ($_ -notmatch '^([0-9a-f]{64})  ([^/\\]+)$') { throw 'Manifesto inválido' }
    $expectedHash = $Matches[1]
    $artifact = Join-Path $package $Matches[2]
    if ((Get-FileHash -LiteralPath $artifact -Algorithm SHA256).Hash.ToLowerInvariant() -ne $expectedHash) { throw 'SHA-256 divergente' }
}
if ((Get-Content -Raw (Join-Path $package 'source-commit.txt')).Trim() -ne $sha) { throw 'SHA da candidata divergente' }
docker load --input (Join-Path $package 'Apollo-P63-Espeteria-Candidata.tar.gz')
if ($LASTEXITCODE) { throw 'Imagem candidata indisponível' }
$candidateId = (Get-Content -Raw (Join-Path $package 'docker-image-id.txt')).Trim()
docker pull mongo:7
if ($LASTEXITCODE) { throw 'Imagem MongoDB indisponível' }
$mongoId = (docker image inspect mongo:7 --format '{{.Id}}').Trim()
.\tools\p6431-endurance.ps1 -Sha $sha -CandidateImageId $candidateId -MongoImageId $mongoId -EvidenceParent $evidence -DockerDataDirectory $dockerData
```

Ajuste `$dockerData` para o diretório real configurado no Docker Desktop. O executor cria rede interna exclusiva e volume próprio. O Mongo e a API escutam no loopback compartilhado pelos contêineres do ensaio. As evidências ficam no diretório persistente escolhido, fora do checkout. A coleta registra SHA, PID, ciclos, tempos UTC e de São Paulo, elapsed monotônico, recursos, reinícios, conciliação, backup e restauração. Capacidade crítica ou lacuna de continuidade bloqueia o resultado. Os volumes ficam preservados para inspeção.

Considere o critério cumprido somente com `status: passed`, `mode: 8h`, `elapsed_seconds >= 28800`, hashes válidos e revisão dos ciclos e alertas. Os registros completos do ensaio longo P64.27 continuam indisponíveis.

Faça primeiro a pré-verificação no computador autorizado. Consulte o caminho real da imagem de disco em **Docker Desktop → Settings → Resources → Advanced**, e substitua os três caminhos do exemplo. Confirme os recursos, valide a candidata com `-Smoke` e confira `smoke_passed` antes de repetir o comando sem essa opção.

```powershell
docker context show
docker context inspect (docker context show) --format '{{.Endpoints.docker.Host}}'
docker info --format '{{.OSType}} {{.NCPU}} {{.MemTotal}}'
Get-Volume | Where-Object DriveLetter | Select-Object DriveLetter,SizeRemaining,Size
```

A capacidade informada de 16 CPUs e 32 GiB precisa ser reconfirmada no host e no Docker Desktop. O executor recusa contexto remoto; execução com rede e volume de laboratório é independente da VPS.
