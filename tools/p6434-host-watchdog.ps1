param(
    [Parameter(Mandatory)][string]$OutputDirectory,
    [Parameter(Mandatory)][int]$LauncherPid
)
$ErrorActionPreference = 'Stop'
Add-Type @'
using System.Runtime.InteropServices;
public static class ApolloEndurancePower {
    [DllImport("kernel32.dll")]
    public static extern uint SetThreadExecutionState(uint flags);
}
'@

$log = Join-Path $OutputDirectory 'host-watchdog.jsonl'
$events = Join-Path $OutputDirectory 'result/events.jsonl'
$control = Join-Path $OutputDirectory 'watchdog.stop'
$failure = Join-Path $OutputDirectory 'watchdog.failed'
$started = Get-Date
$previousUtc = [DateTime]::UtcNow

function Write-HostEvent($Kind, $Detail) {
    @{ utc = [DateTime]::UtcNow.ToString('o'); event = $Kind; detail = $Detail } |
        ConvertTo-Json -Compress | Add-Content -LiteralPath $log -Encoding UTF8
}

function Confirm-NoSuspension {
    # XPath returns an empty collection when the interval contains no matching events.
    $query = [System.Diagnostics.Eventing.Reader.EventLogQuery]::new(
        'System', [System.Diagnostics.Eventing.Reader.PathType]::LogName,
        "*[System[Provider[@Name='Microsoft-Windows-Kernel-Power'] and EventID=42 and TimeCreated[@SystemTime >= '$($started.ToUniversalTime().ToString('o'))']]]")
    $reader = [System.Diagnostics.Eventing.Reader.EventLogReader]::new($query)
    try {
        $event = $reader.ReadEvent()
        if ($null -ne $event) {
            try { throw "Suspensão do Windows registrada em $($event.TimeCreated)." }
            finally { $event.Dispose() }
        }
    }
    finally { $reader.Dispose() }
}

try {
    if ([ApolloEndurancePower]::SetThreadExecutionState([uint32]2147483649) -eq 0) {
        throw 'Windows recusou o pedido de manter o sistema ativo.'
    }
    Confirm-NoSuspension
    Write-HostEvent 'ready' 'Pedido de energia ativo e log de sistema acessível.'
    New-Item -ItemType File -Path (Join-Path $OutputDirectory 'watchdog.ready') | Out-Null
    while (-not (Test-Path -LiteralPath $control)) {
        if (-not (Get-Process -Id $LauncherPid -ErrorAction SilentlyContinue)) {
            throw 'O launcher encerrou antes do término do monitor.'
        }
        $now = [DateTime]::UtcNow
        $gap = ($now - $previousUtc).TotalSeconds
        if ($gap -gt 45 -or $gap -lt 0) { throw "Intervalo anormal no monitor do host: ${gap}s." }
        $previousUtc = $now
        $heartbeat = Get-Item -LiteralPath $events -ErrorAction SilentlyContinue
        if ($heartbeat -and ($now - $heartbeat.LastWriteTimeUtc).TotalSeconds -gt 90) {
            throw 'Executor sem atualização há mais de 90 segundos.'
        }
        Confirm-NoSuspension
        Write-HostEvent 'heartbeat' $gap
        Start-Sleep -Seconds 10
    }
    Confirm-NoSuspension
    Write-HostEvent 'completed' 'Sem suspensão registrada durante a janela monitorada.'
}
catch {
    Set-Content -LiteralPath $failure -Value $_.Exception.Message
    New-Item -ItemType File -Path (Join-Path $OutputDirectory 'stop.request') -Force | Out-Null
    Write-HostEvent 'interrupted' $_.Exception.Message
    throw
}
finally {
    $released = [ApolloEndurancePower]::SetThreadExecutionState([uint32]2147483648)
    Write-HostEvent 'power_request_released' ($released -ne 0)
    if ($released -eq 0) { throw 'Windows recusou a liberação explícita do pedido de energia.' }
}
