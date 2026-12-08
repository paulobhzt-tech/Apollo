param([Parameter(Mandatory)][string]$PackageDirectory)
$ErrorActionPreference = 'Stop'
$package = (Resolve-Path -LiteralPath $PackageDirectory).Path
$m = Get-Content "$package/manifesto.json" -Raw | ConvertFrom-Json
$installer = Join-Path $package 'Apollo-Print-Agent-Nativo-Candidato.exe'
$originalLocal = $env:LOCALAPPDATA
$env:LOCALAPPDATA = (New-Item -ItemType Directory (Join-Path $package ('p-' + [guid]::NewGuid().ToString('N').Substring(0,12)))).FullName
$legacy = Join-Path $package 'legacy-fixture'
$profile = "qa-" + [guid]::NewGuid().ToString('N').Substring(0,12)
$root = Join-Path $env:LOCALAPPDATA 'ApolloPrintAgent'
$data = (New-Item -ItemType Directory "$root/profiles/$profile" -Force).FullName
$credential = ConvertFrom-SecureString (ConvertTo-SecureString 'Apollo-DPAPI-Fixture!' -AsPlainText -Force)
@{credential_dpapi=$credential} | ConvertTo-Json | Set-Content "$data/terminal.json"
Set-Content "$data/pending.json" '{"outcome":"indeterminate"}'
$hashes = @(Get-ChildItem $data -File | Get-FileHash)
$registry = 'HKCU:\Software\Microsoft\Windows\CurrentVersion\Run'
$keyName = "ApolloPrintNative-$profile"
$versionPath = "$root/versions/$($m.version)"
$manager = "$versionPath/ApolloPrintManager.exe"
$startRegistered = $false
function Invoke-Setup([string[]]$Arguments, [string]$Name, [string]$ExpectedError='', [string]$Executable=$installer, [string]$TempDirectory) {
    $stdout = Join-Path $package "$Name.out"
    $stderr = Join-Path $package "$Name.err"
    $info = New-Object Diagnostics.ProcessStartInfo
    $info.FileName = $Executable
    $info.Arguments = $Arguments -join ' '
    $info.UseShellExecute = $false
    $info.CreateNoWindow = $true
    $info.RedirectStandardOutput = $true
    $info.RedirectStandardError = $true
    $info.StandardErrorEncoding = [Text.Encoding]::UTF8
    if ($TempDirectory) {
        $info.EnvironmentVariables['TEMP'] = $TempDirectory
        $info.EnvironmentVariables['TMP'] = $TempDirectory
    }
    $process = [Diagnostics.Process]::Start($info)
    try {
        $output = $process.StandardOutput.ReadToEndAsync()
        $errorOutput = $process.StandardError.ReadToEndAsync()
        if (!$process.WaitForExit(30000)) { $process.Kill(); throw "Timeout $Name." }
        Set-Content -LiteralPath $stdout -Value ($output.GetAwaiter().GetResult())
        $detail = $errorOutput.GetAwaiter().GetResult()
        Set-Content -LiteralPath $stderr -Value $detail
        $code = $process.ExitCode
        $expectedCode = if ($ExpectedError) { 1 } else { 0 }
        $actualError = ($detail.Trim() -split ':',2)[0]
        if ($code -ne $expectedCode -or $actualError -cne $ExpectedError) {
            throw "$Name terminou com código ${code}: $detail"
        }
    } finally { $process.Dispose() }
}
try {
    Set-Content -LiteralPath $installer -Stream Zone.Identifier -Value "[ZoneTransfer]`nZoneId=3"
    & "$PSScriptRoot/build-print-native-candidate.ps1" -Commit $m.commit -OutputDirectory $legacy -Milestone p64.36
    $legacyInstaller = Join-Path $legacy 'Apollo-Print-Agent-Nativo-Candidato.exe'
    $legacyVersion = (Get-Content "$legacy/manifesto.json" -Raw | ConvertFrom-Json).version
    $legacyVersionPath = "$root/versions/$legacyVersion"
    Invoke-Setup @('--verify-install') 'instalacao-legada' -Executable $legacyInstaller
    $legacyHashes = @(Get-ChildItem $legacyVersionPath -File | Get-FileHash)
    $longTemp = Join-Path $env:LOCALAPPDATA ('t' * [Math]::Max(1, 225 - $env:LOCALAPPDATA.Length))
    New-Item -ItemType Directory -Path $longTemp | Out-Null
    Invoke-Setup @('--verify-install') 'atualizacao-temp-longo' -TempDirectory $longTemp
    if (Compare-Object $legacyHashes @(Get-ChildItem $legacyVersionPath -File | Get-FileHash) -Property Path,Hash) {
        throw 'A atualização alterou a versão legada.'
    }
    Invoke-Setup @('--verify-install') 'reinstalacao'
    foreach ($exe in @('ApolloPrintManager.exe','ApolloPrintWorker.exe')) {
        if ((Get-Content "$versionPath/$exe" -Stream Zone.Identifier -Raw) -notmatch 'ZoneId=3') { throw 'Marca de origem perdida.' }
    }
    foreach ($exe in @('ApolloPrintManager.exe','ApolloPrintWorker.exe')) {
        [xml]$networkPolicy = Get-Content -LiteralPath "$versionPath/$exe.config" -Raw
        if ($networkPolicy.configuration.startup.supportedRuntime.sku -ne '.NETFramework,Version=v4.8' -or
            $networkPolicy.configuration.runtime.AppContextSwitchOverrides.value -notmatch 'DontEnableSystemDefaultTlsVersions=false') {
            throw 'Política TLS do executável ausente ou incompatível.'
        }
    }
    if ($env:GITHUB_REF_NAME -eq 'feat/p64-38-1-pareamento-nativo') {
        & $manager probe https://lab.apollo-pdv.com
        if ($LASTEXITCODE) { throw 'O gerenciador instalado não alcançou a rota HTTPS real do laboratório.' }
    }
    $lock = [IO.File]::Open("$data/worker.lock",'OpenOrCreate','ReadWrite','None')
    try {
        Invoke-Setup @('--verify-retire',$m.version) 'retirada-ocupada' 'WORKER_BUSY'
    } finally { $lock.Dispose() }
    $invalidVersion = $m.version + '/..'
    Invoke-Setup @('--verify-retire',$invalidVersion) 'retirada-versao-invalida' 'INVALID_NATIVE_VERSION'
    Invoke-Setup @('--verify-retire',$legacyVersion) 'retirada-legada'
    if (Test-Path $legacyVersionPath) { throw 'Versão legada não foi retirada.' }
    Invoke-Setup @('--verify-install') 'retorno-legado' -Executable $legacyInstaller
    if (Compare-Object $legacyHashes @(Get-ChildItem $legacyVersionPath -File | Get-FileHash) -Property Path,Hash) {
        throw 'O retorno não reproduziu a versão legada.'
    }
    Invoke-Setup @('--verify-retire',$m.version) 'retirada'
    if ((Test-Path $versionPath) -or @(Get-ChildItem "$root/retired" -Directory -Filter "$($m.version)-*").Count -ne 1) {
        throw 'Versão não foi retirada.'
    }
    Invoke-Setup @('--verify-install') 'retorno'
    & $manager autostart $profile on
    if ($LASTEXITCODE) { throw 'Não registrou inicialização candidata.' }
    $startRegistered = $true
    $value = Get-ItemPropertyValue $registry -Name $keyName
    if ($value -notmatch 'ApolloPrintWorker.exe" --profile qa-') { throw 'Inicialização aponta para executável inesperado.' }
    Invoke-Setup @('--verify-retire',$m.version) 'retirada-autoinicio' 'AUTOSTART_REGISTERED'
    if (!(Test-Path $manager)) { throw 'A recusa por autoinício alterou a instalação.' }
    & $manager autostart $profile off
    if ($LASTEXITCODE) { throw 'Não removeu inicialização candidata.' }
    $startRegistered = $false
    $after = @(Get-ChildItem $data -Filter '*.json' -File | Get-FileHash)
    if (Compare-Object $hashes $after -Property Path,Hash) { throw 'Configuração ou pendência alterada.' }
    @{commit=$m.commit;version=$m.version;atualizacao='P64.36 e P64.38.1 lado a lado com TEMP longo';reinstalacao='ok';marca_download='preservada';registro_autoinicio='on/off verificado sem logon';retirada='das duas versões, com DPAPI e pendências intactas';retorno='ok'} |
        ConvertTo-Json | Set-Content "$package/resultado-ciclo.json" -Encoding ASCII
} finally {
    if ($startRegistered) { Remove-ItemProperty -Path $registry -Name $keyName -ErrorAction SilentlyContinue }
    $env:LOCALAPPDATA = $originalLocal
}
