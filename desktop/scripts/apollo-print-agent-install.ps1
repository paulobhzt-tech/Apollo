#requires -Version 5.1
[CmdletBinding()]
param([switch]$NoLaunch)
$ErrorActionPreference = 'Stop'
$base = Join-Path $env:LOCALAPPDATA 'ApolloPrintAgent'
$versions = Join-Path $base 'versions'
$versionFile = Join-Path $PSScriptRoot 'VERSION.txt'
$version = (Get-Content -LiteralPath $versionFile -Raw).Trim()
if ($version -cnotmatch '^[A-Za-z0-9][A-Za-z0-9.-]{0,63}$') { throw 'Versão inválida no pacote.' }
$target = Join-Path $versions $version
New-Item -ItemType Directory -Path $versions -Force | Out-Null
$installLock = [IO.File]::Open((Join-Path $base 'install.lock'), 'OpenOrCreate', 'ReadWrite', 'None')
$stage = Join-Path $versions ('.stage-' + [guid]::NewGuid().ToString('N'))
try {
    $names = @('apollo-print-agent.ps1', 'apollo-print-agent-config.ps1', 'apollo-print-agent-task.ps1',
        'ApolloAgentReceipt.cs', 'VERSION.txt', 'MANUAL.md', 'MATRIZ-EPSON-CONSOLIDADA.md')
    $homes = @($base)
    $profileDir = Join-Path $base 'profiles'
    if (Test-Path -LiteralPath $profileDir) {
        $homes += @(Get-ChildItem -LiteralPath $profileDir -Directory | Select-Object -ExpandProperty FullName)
    }
    foreach ($homePath in $homes) {
        $lock = Join-Path $homePath 'worker.lock'
        if (!(Test-Path -LiteralPath $lock)) { continue }
        try { [IO.File]::Open($lock, 'Open', 'ReadWrite', 'None').Dispose() }
        catch [IO.IOException] { throw "Encerre o agente do perfil $([IO.Path]::GetFileName($homePath)) antes de instalar." }
    }
    if (Test-Path -LiteralPath $target) {
        foreach ($name in $names) {
            $source = Get-FileHash -LiteralPath (Join-Path $PSScriptRoot $name) -Algorithm SHA256
            $installed = Get-FileHash -LiteralPath (Join-Path $target $name) -Algorithm SHA256
            if ($source.Hash -ne $installed.Hash) { throw 'A versão já existe com arquivos diferentes.' }
        }
    } else {
        New-Item -ItemType Directory -Path $stage | Out-Null
        foreach ($name in $names) {
            Copy-Item -LiteralPath (Join-Path $PSScriptRoot $name) -Destination $stage
        }
        [IO.Directory]::Move($stage, $target)
    }
    $powershell = Join-Path $PSHOME 'powershell.exe'
    if (!$NoLaunch) {
        $startMenu = [Environment]::GetFolderPath('Programs')
        $shell = New-Object -ComObject WScript.Shell
        $shortcut = $shell.CreateShortcut((Join-Path $startMenu 'Apollo Print Agent.lnk'))
        $shortcut.TargetPath = $powershell
        $shortcut.Arguments = '-NoProfile -File "{0}"' -f (Join-Path $target 'apollo-print-agent-config.ps1')
        $shortcut.WorkingDirectory = $target
        $shortcut.Save()
        Start-Process $powershell -ArgumentList $shortcut.Arguments
    }
    Write-Output $target
} finally {
    if (Test-Path -LiteralPath $stage) { Remove-Item -LiteralPath $stage -Recurse }
    $installLock.Dispose()
}
