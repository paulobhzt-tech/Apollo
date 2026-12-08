param(
    [Parameter(Mandatory)][ValidatePattern('^[0-9a-f]{40}$')][string]$Sha,
    [Parameter(Mandatory)][ValidatePattern('^sha256:[0-9a-f]{64}$')][string]$CandidateImageId,
    [Parameter(Mandatory)][ValidatePattern('^sha256:[0-9a-f]{64}$')][string]$MongoImageId,
    [Parameter(Mandatory)][string]$EvidenceParent,
    [Parameter(Mandatory)][string]$DockerDataDirectory,
    [switch]$Smoke
)
$ErrorActionPreference = 'Stop'
$PSNativeCommandUseErrorActionPreference = $false

function Invoke-NativeChecked {
    param([string]$File, [string[]]$Arguments)
    & $File @Arguments
    if ($LASTEXITCODE -ne 0) { throw "$File encerrou com código $LASTEXITCODE." }
}

function Get-HostVolumes {
    foreach ($item in @($script:evidenceFull, $script:dockerFull)) {
        $root = [IO.Path]::GetPathRoot($item)
        if ($root -notmatch '^[A-Z]:\\$') { throw 'Use volumes locais com letra de unidade.' }
        $drive = [IO.DriveInfo]::new($root)
        if ($drive.DriveType -ne [IO.DriveType]::Fixed) { throw 'Use volumes locais fixos.' }
        [pscustomobject]@{ root = $root; available_gib = [math]::Floor($drive.AvailableFreeSpace / 1GB) }
    }
}

$repo = (Resolve-Path (Join-Path $PSScriptRoot '..')).Path
$head = (Invoke-NativeChecked git @('-C', $repo, 'rev-parse', 'HEAD')).Trim()
if ($head -ne $Sha) { throw "Checkout divergente do SHA solicitado: $head." }
if ($env:DOCKER_HOST) { throw 'Remova DOCKER_HOST da sessão e selecione o Docker Desktop local.' }
$context = (Invoke-NativeChecked docker @('context', 'show')).Trim()
$endpoint = (Invoke-NativeChecked docker @('context', 'inspect', $context, '--format', '{{.Endpoints.docker.Host}}')).Trim()
if ($endpoint -notin @('npipe:////./pipe/dockerDesktopLinuxEngine', 'npipe:////./pipe/docker_engine')) {
    throw 'Selecione um contexto local do Docker Desktop antes de executar o ensaio.'
}
$evidenceFull = (Resolve-Path -LiteralPath $EvidenceParent).Path
$dockerFull = (Resolve-Path -LiteralPath $DockerDataDirectory).Path
$repoPrefix = $repo.TrimEnd('\') + '\'
if ($evidenceFull.Equals($repo, [StringComparison]::OrdinalIgnoreCase) -or
    $evidenceFull.StartsWith($repoPrefix, [StringComparison]::OrdinalIgnoreCase)) {
    throw 'O destino de evidências deve ficar fora do checkout.'
}
foreach ($path in @($evidenceFull, $dockerFull)) {
    if ($path.Contains(',')) { throw 'Use um caminho local sem vírgulas.' }
}
$volumes = @(Get-HostVolumes)
if (@($volumes | Where-Object { $_.available_gib -lt 20 }).Count -gt 0) {
    throw 'Reserve ao menos 20 GiB livres nos volumes de evidências e dados do Docker Desktop.'
}
$engine = Invoke-NativeChecked docker @('info', '--format', '{{.OSType}} {{.NCPU}} {{.MemTotal}}')
$parts = $engine -split ' '
if ($parts[0] -ne 'linux' -or [int]$parts[1] -lt 4 -or [long]$parts[2] -lt 6GB) {
    throw 'Use Docker Desktop Linux com pelo menos 4 CPUs e 6 GiB de RAM para o laboratório.'
}
foreach ($image in @($CandidateImageId, $MongoImageId)) {
    $actual = Invoke-NativeChecked docker @('image', 'inspect', '--format', '{{.Id}}', $image)
    if ($actual -ne $image) { throw 'A imagem local diverge do ID solicitado.' }
}

$id = [Guid]::NewGuid().ToString('N').Substring(0, 12)
$prefix = "apollo-p6431-$id"
$network = "$prefix-network"
$mongo = "$prefix-mongo"
$runner = "$prefix-runner"
$output = Join-Path $evidenceFull $prefix
$volume = "$prefix-data"
$stage = Join-Path ([IO.Path]::GetTempPath()) "$prefix-source"
$archive = "$stage.zip"
$ownsNetwork = $false
$ownsMongo = $false
$ownsRunner = $false
$watchdog = $null
try {
    New-Item -ItemType Directory -Path $output, $stage | Out-Null
    Invoke-NativeChecked git @('-C', $repo, 'archive', '--format=zip', "-o$archive", $Sha, 'tools', 'local-server/gerar-certificado.py')
    Expand-Archive -LiteralPath $archive -DestinationPath $stage
    [pscustomobject]@{
        sha = $Sha; candidate_image_id = $CandidateImageId; mongo_image_id = $MongoImageId
        engine = $engine; host_volumes = $volumes
        network = $network; mongo = $mongo; runner = $runner; database_volume = $volume; smoke = $Smoke.IsPresent
        launcher_pid = $PID; utc = [DateTimeOffset]::UtcNow.ToString('o')
    } | ConvertTo-Json -Depth 5 | Set-Content -Encoding UTF8 (Join-Path $output 'launcher.json')

    $watchdog = Start-Job -FilePath (Join-Path $PSScriptRoot 'p6434-host-watchdog.ps1') -ArgumentList $output, $PID
    $watchdogReady = Join-Path $output 'watchdog.ready'
    for ($attempt = 0; $attempt -lt 30 -and -not (Test-Path -LiteralPath $watchdogReady); $attempt++) {
        if ($watchdog.State -in 'Failed', 'Stopped', 'Completed') { break }
        Start-Sleep -Seconds 1
    }
    if (-not (Test-Path -LiteralPath $watchdogReady)) { throw 'Monitor de energia indisponível.' }

    Invoke-NativeChecked docker @('network', 'create', '--internal', '--label', "apollo.lab=$id", $network) | Out-Null
    $ownsNetwork = $true
    Invoke-NativeChecked docker @('volume', 'create', '--label', "apollo.lab=$id", $volume) | Out-Null
    Invoke-NativeChecked docker @('run', '-d', '--name', $mongo, '--network', $network, '--label', "apollo.lab=$id",
        '--mount', "type=volume,source=$volume,destination=/data/db", '--memory', '2g', '--cpus', '2', '--ulimit', 'nofile=32768:32768',
        '--log-opt', 'max-size=10m', '--log-opt', 'max-file=3', $MongoImageId,
        'mongod', '--bind_ip', '127.0.0.1', '--replSet', 'apollo', '--wiredTigerCacheSizeGB', '0.5') | Out-Null
    $ownsMongo = $true
    $ready = $false
    for ($attempt = 0; $attempt -lt 45; $attempt++) {
        & docker exec $mongo mongosh --quiet --eval 'quit(db.adminCommand({ping:1}).ok ? 0 : 1)' 2>&1 | Out-Null
        if ($LASTEXITCODE -eq 0) { $ready = $true; break }
        Start-Sleep -Seconds 1
    }
    if (-not $ready) { throw 'MongoDB exclusivo indisponível.' }
    Invoke-NativeChecked docker @('exec', $mongo, 'mongosh', '--quiet', '--eval',
        'quit(rs.initiate({_id:"apollo",members:[{_id:0,host:"127.0.0.1:27017"}]}).ok ? 0 : 1)') | Out-Null

    $args = @('run', '-d', '--init', '--name', $runner, '--network', "container:$mongo", '--label', "apollo.lab=$id",
        '--mount', "type=bind,source=$stage,destination=/scenario,readonly",
        '--mount', "type=bind,source=$output,destination=/evidence", '--memory', '3g', '--cpus', '2',
        '--log-opt', 'max-size=10m', '--log-opt', 'max-file=3', '--entrypoint', 'python', $CandidateImageId,
        '/scenario/tools/p6431-capacity.py', '--path', '/evidence', '--path', '/tmp',
        '--min-free-mib', '4096', '--log', '/evidence/capacity.jsonl', '--', 'python',
        '/scenario/tools/p6431-endurance.py', '--sha', $Sha, '--output', '/evidence/result')
    if ($Smoke) { $args += '--smoke' }
    Invoke-NativeChecked docker $args | Out-Null
    $ownsRunner = $true

    Write-Host "Acompanhe o progresso em $output. Contêiner: $runner."
    while ((Invoke-NativeChecked docker @('inspect', '--format', '{{.State.Running}}', $runner)) -eq 'true') {
        if ($watchdog.State -ne 'Running' -or (Test-Path -LiteralPath (Join-Path $output 'watchdog.failed'))) {
            throw 'O monitor independente interrompeu o ensaio. Consulte host-watchdog.jsonl.'
        }
        $metrics = @{ utc = [DateTimeOffset]::UtcNow.ToString('o'); volumes = @(Get-HostVolumes) }
        $metrics['containers'] = @(Invoke-NativeChecked docker @('stats', '--no-stream', '--format', '{{json .}}', $runner, $mongo))
        ConvertTo-Json -InputObject $metrics -Compress -Depth 5 | Add-Content -Encoding UTF8 (Join-Path $output 'host-resources.jsonl')
        if (@($metrics.volumes | Where-Object { $_.available_gib -lt 8 }).Count -gt 0) {
            New-Item -ItemType File -Path (Join-Path $output 'stop.request') -Force | Out-Null
        }
        Start-Sleep -Seconds 10
    }
    $code = [int](Invoke-NativeChecked docker @('inspect', '--format', '{{.State.ExitCode}}', $runner))
    if ($code -ne 0) { throw "Ensaio bloqueado. Código $code. Consulte $output." }
    $result = Get-Content -Raw -LiteralPath (Join-Path $output 'result/result.json') | ConvertFrom-Json
    $expected = if ($Smoke) { 'smoke_passed' } else { 'passed' }
    if ($result.sha -ne $Sha -or $result.status -ne $expected -or (-not $Smoke -and $result.elapsed_seconds -lt 28800)) {
        throw 'Resultado inconsistente com o SHA, o modo ou a duração solicitada.'
    }
    New-Item -ItemType File -Path (Join-Path $output 'watchdog.stop') | Out-Null
    Wait-Job $watchdog -Timeout 25 | Out-Null
    if ($watchdog.State -ne 'Completed') { throw 'O monitor não confirmou a continuidade do host.' }
    $result
}
finally {
    if ($watchdog) {
        if ($watchdog.State -eq 'Running') {
            New-Item -ItemType File -Path (Join-Path $output 'watchdog.stop') -Force | Out-Null
            Wait-Job $watchdog -Timeout 25 | Out-Null
        }
        if ($watchdog.State -eq 'Running') { Stop-Job $watchdog }
        Receive-Job $watchdog -ErrorAction Continue 2>&1 |
            Set-Content -Encoding UTF8 (Join-Path $output 'watchdog-job.log')
        Remove-Job $watchdog
    }
    if ($ownsRunner) {
        & docker stop -t 30 $runner 2>&1 | Out-Null
        & docker logs $runner 2>&1 | Set-Content -Encoding UTF8 (Join-Path $output 'runner.log')
    }
    if ($ownsMongo) {
        & docker stop -t 30 $mongo 2>&1 | Out-Null
        & docker logs $mongo 2>&1 | Set-Content -Encoding UTF8 (Join-Path $output 'mongo.log')
    }
    if ($ownsNetwork) { & docker network rm $network 2>&1 | Out-Null }
    if (Test-Path -LiteralPath $stage) { Remove-Item -Recurse -Force -LiteralPath $stage }
    if (Test-Path -LiteralPath $archive) { Remove-Item -Force -LiteralPath $archive }
    if (Test-Path -LiteralPath $output) {
        $utf8 = [Text.UTF8Encoding]::new($false)
        $entries = Get-ChildItem -LiteralPath $output -File -Recurse | Sort-Object FullName | ForEach-Object {
            $relative = $_.FullName.Substring($output.Length + 1).Replace('\', '/')
            "$((Get-FileHash -LiteralPath $_.FullName -Algorithm SHA256).Hash.ToLowerInvariant())  $relative"
        }
        [IO.File]::WriteAllLines((Join-Path $output 'SHA256SUMS.txt'), @($entries), $utf8)
    }
}
