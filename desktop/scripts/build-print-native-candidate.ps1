param(
    [Parameter(Mandatory)][ValidatePattern('^[0-9a-f]{40}$')][string]$Commit,
    [Parameter(Mandatory)][string]$OutputDirectory,
    [ValidateSet('p64.36','p64.38.1')][string]$Milestone = 'p64.38.1'
)
$ErrorActionPreference = 'Stop'
$out = (New-Item -ItemType Directory -Path $OutputDirectory -Force).FullName
$stage = (New-Item -ItemType Directory -Path (Join-Path $out 'stage')).FullName
$version = "3.0.1-print-native-$Milestone-" + $Commit.Substring(0,12)
$csc = Join-Path $env:WINDIR 'Microsoft.NET\Framework64\v4.0.30319\csc.exe'
$refs = @('/reference:System.Drawing.dll','/reference:System.Security.dll','/reference:System.Web.Extensions.dll')
$repo = (Resolve-Path (Join-Path $PSScriptRoot '../..')).Path
Push-Location $PSScriptRoot
try {
    & $csc /nologo /target:winexe /main:ApolloPrintWorker @refs "/out:$stage\ApolloPrintWorker.exe" ApolloPrintWorker.cs ApolloAgentReceipt.cs
    if ($LASTEXITCODE) { throw 'Falha ao compilar o worker.' }
    & $csc /nologo /main:ApolloPrintManager @refs "/out:$stage\ApolloPrintManager.exe" ApolloPrintManager.cs ApolloPrintWorker.cs ApolloAgentReceipt.cs
    if ($LASTEXITCODE) { throw 'Falha ao compilar o gerenciador.' }
    foreach ($exe in @('ApolloPrintManager.exe','ApolloPrintWorker.exe')) {
        Copy-Item 'ApolloPrintNative.config' (Join-Path $stage "$exe.config")
    }
    Copy-Item "$repo/docs/p64-35/PRINT-AGENT-NATIVO.md" "$stage/MANUAL.md"
    Copy-Item "$repo/docs/p64-35/MATRIZ-EPSON-CONSOLIDADA.md" $stage
    Set-Content "$stage/VERSION.txt" $version -Encoding ascii
    $zip = Join-Path $out 'Apollo-Print-Agent-Nativo-Componentes.zip'
    Compress-Archive -LiteralPath @(Get-ChildItem $stage -File | Select-Object -ExpandProperty FullName) -DestinationPath $zip
    $installer = Join-Path $out 'Apollo-Print-Agent-Nativo-Candidato.exe'
    & $csc /nologo /target:winexe /define:NATIVE_AGENT_CANDIDATE "/out:$installer" "/resource:$zip,ApolloPrintAgent.zip" /reference:System.IO.Compression.dll /reference:System.Windows.Forms.dll ApolloPrintAgentSetup.cs
    if ($LASTEXITCODE) { throw 'Falha ao compilar o instalador candidato.' }
    @{ commit=$Commit; version=$version; edition='native-candidate'; signature=[string](Get-AuthenticodeSignature $installer).Status } |
        ConvertTo-Json | Set-Content "$out/manifesto.json" -Encoding ascii
    Get-ChildItem $out -File | Get-FileHash | ForEach-Object {
        "$($_.Hash.ToLowerInvariant())  $([IO.Path]::GetFileName($_.Path))"
    } | Set-Content "$out/SHA256SUMS.txt" -Encoding ascii
} finally { Pop-Location }
