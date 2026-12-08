param([Parameter(Mandatory)][string]$PackageDirectory)
$ErrorActionPreference = 'Stop'
$package = (Resolve-Path -LiteralPath $PackageDirectory).Path
$m = Get-Content "$package/manifesto.json" -Raw | ConvertFrom-Json
$installer = Join-Path $package 'Apollo-Print-Agent-Nativo-Candidato.exe'
$originalLocal = $env:LOCALAPPDATA
$env:LOCALAPPDATA = (New-Item -ItemType Directory (Join-Path $package ('perfil-' + [guid]::NewGuid().ToString('N')))).FullName
$profile = "qa-" + [guid]::NewGuid().ToString('N').Substring(0,12)
$root = Join-Path $env:LOCALAPPDATA 'ApolloPrintAgent'
$data = (New-Item -ItemType Directory "$root/profiles/$profile" -Force).FullName
Set-Content "$data/terminal.json" '{"fixture":true}'
Set-Content "$data/pending.json" '{"outcome":"indeterminate"}'
$hashes = @(Get-ChildItem $data -File | Get-FileHash)
$registry = 'HKCU:\Software\Microsoft\Windows\CurrentVersion\Run'
$keyName = "ApolloPrintNative-$profile"
$versionPath = "$root/versions/$($m.version)"
$manager = "$versionPath/ApolloPrintManager.exe"
$startRegistered = $false
function Invoke-Setup([string[]]$Arguments, [string]$Name, [bool]$ExpectFailure=$false) {
    $stdout = Join-Path $package "$Name.out"
    $stderr = Join-Path $package "$Name.err"
    $info = New-Object Diagnostics.ProcessStartInfo
    $info.FileName = $installer
    $info.Arguments = $Arguments -join ' '
    $info.UseShellExecute = $false
    $info.CreateNoWindow = $true
    $info.RedirectStandardOutput = $true
    $info.RedirectStandardError = $true
    $process = [Diagnostics.Process]::Start($info)
    try {
        $output = $process.StandardOutput.ReadToEndAsync()
        $errorOutput = $process.StandardError.ReadToEndAsync()
        if (!$process.WaitForExit(30000)) { $process.Kill(); throw "Timeout $Name." }
        Set-Content -LiteralPath $stdout -Value ($output.GetAwaiter().GetResult())
        $detail = $errorOutput.GetAwaiter().GetResult()
        Set-Content -LiteralPath $stderr -Value $detail
        $code = $process.ExitCode
        if (($code -ne 0) -ne $ExpectFailure) { throw "$Name terminou com código ${code}: $detail" }
    } finally { $process.Dispose() }
}
try {
    Set-Content -LiteralPath $installer -Stream Zone.Identifier -Value "[ZoneTransfer]`nZoneId=3"
    Invoke-Setup @('--verify-install') 'instalacao'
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
    try { Invoke-Setup @('--verify-retire',$m.version) 'retirada-ocupada' $true } finally {$lock.Dispose()}
    & $manager autostart $profile on
    if ($LASTEXITCODE) { throw 'Não registrou inicialização candidata.' }
    $startRegistered = $true
    $value = Get-ItemPropertyValue $registry -Name $keyName
    if ($value -notmatch 'ApolloPrintWorker.exe" --profile qa-') { throw 'Inicialização aponta para executável inesperado.' }
    Invoke-Setup @('--verify-retire',$m.version) 'retirada-autoinicio' $true
    & $manager autostart $profile off
    if ($LASTEXITCODE) { throw 'Não removeu inicialização candidata.' }
    $startRegistered = $false
    Invoke-Setup @('--verify-retire',$m.version) 'retirada'
    if ((Test-Path $versionPath) -or @(Get-ChildItem "$root/retired" -Directory).Count -ne 1) { throw 'Versão não foi retirada.' }
    Invoke-Setup @('--verify-install') 'retorno'
    $after = @(Get-ChildItem $data -Filter '*.json' -File | Get-FileHash)
    if (Compare-Object $hashes $after -Property Path,Hash) { throw 'Configuração ou pendência alterada.' }
    @{commit=$m.commit;version=$m.version;instalacao='ok';reinstalacao='ok';marca_download='preservada';registro_autoinicio='on/off verificado sem logon';retirada='versão movida com perfis intactos';retorno='ok'} |
        ConvertTo-Json | Set-Content "$package/resultado-ciclo.json" -Encoding ASCII
} finally {
    if ($startRegistered) { Remove-ItemProperty -Path $registry -Name $keyName -ErrorAction SilentlyContinue }
    $env:LOCALAPPDATA = $originalLocal
}
