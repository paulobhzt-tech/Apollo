#requires -Version 5.1
[CmdletBinding(DefaultParameterSetName='Run')]
param(
    [Parameter(Mandatory, ParameterSetName='Pair')][uri]$Server,
    [Parameter(Mandatory, ParameterSetName='Pair')][string]$Queue,
    [Parameter(Mandatory, ParameterSetName='Pair')][switch]$Pair,
    [Parameter(ParameterSetName='Pair')][Security.SecureString]$PairCredential,
    [Parameter(Mandatory, ParameterSetName='TestPrint')][switch]$TestPrint,
    [Parameter(Mandatory, ParameterSetName='ListPrinters')][switch]$ListPrinters,
    [Parameter(ParameterSetName='Pair')][ValidateSet(58, 80)][int]$PaperWidthMm = 80,
    [Parameter(Mandatory, ParameterSetName='UpdateReceipt')][switch]$UpdateReceipt,
    [Parameter(ParameterSetName='Pair')]
    [Parameter(Mandatory, ParameterSetName='UpdateReceipt')]
    [ValidateSet('generic', 'epson-tm-t20x')][string]$ReceiptProfile = 'generic',
    [ValidatePattern('^[A-Za-z0-9_-]{1,40}$')][string]$Profile = 'default'
)
$ErrorActionPreference = 'Stop'
if ($ListPrinters) {
    Add-Type -AssemblyName System.Drawing
    [Drawing.Printing.PrinterSettings]::InstalledPrinters
    return
}
$root = Join-Path $env:LOCALAPPDATA 'ApolloPrintAgent'
if ($Profile -ne 'default') { $root = Join-Path (Join-Path $root 'profiles') $Profile }
New-Item -ItemType Directory -Path $root -Force | Out-Null
$gate = [IO.File]::Open((Join-Path $root 'worker.lock'), 'OpenOrCreate', 'ReadWrite', 'None')
$configPath = Join-Path $root 'terminal.json'
$pendingPath = Join-Path $root 'pending.json'
$logPath = Join-Path $root 'agent.log'
$stopPath = Join-Path $root 'stop.request'

function Write-AgentStatus([string]$Message) {
    try {
        if ((Test-Path -LiteralPath $logPath) -and (Get-Item -LiteralPath $logPath).Length -gt 262144) {
            Move-Item -LiteralPath $logPath -Destination "$logPath.previous" -Force
        }
        Add-Content -LiteralPath $logPath -Encoding UTF8 -Value "$([DateTimeOffset]::UtcNow.ToString('o')) $Message"
    } catch {
        Write-Warning 'Não foi possível registrar o estado local.'
    }
}

function Write-State($path, $data) {
    $temp = "$path.tmp"
    $bytes = [Text.Encoding]::UTF8.GetBytes(($data | ConvertTo-Json -Compress -Depth 6))
    $stream = [IO.File]::Open($temp, 'Create', 'Write', 'None')
    try { $stream.Write($bytes, 0, $bytes.Length); $stream.Flush($true) }
    finally { $stream.Dispose() }
    if ([IO.File]::Exists($path)) { [IO.File]::Replace($temp, $path, [NullString]::Value) }
    else { [IO.File]::Move($temp, $path) }
}

function Test-PrintIdentity($record) {
    return ($record.ticket_id -is [string] -and $record.ticket_id -cmatch '^[A-Za-z0-9_-]{1,100}$' -and
        $record.attempt_id -is [string] -and $record.attempt_id -cmatch '^[0-9a-f]{32}$' -and
        $record.station -is [string] -and $record.station -cmatch '^[a-z0-9][a-z0-9_-]{0,99}$')
}

function Test-PrintInteger($value) {
    return ($value -is [int] -or $value -is [long])
}

function Read-PendingPrint {
    $content = (Get-Content -LiteralPath $pendingPath -Raw -Encoding UTF8)
    if (!$content -or !$content.TrimStart().StartsWith('{')) {
        throw 'pending.json inválido preservado. Confira o Apollo, a fila e o papel antes de retomar.'
    }
    $record = ConvertFrom-Json -InputObject $content
    $accepted = $record.accepted
    $started = $record.started
    $validProgress = (Test-PrintInteger $accepted) -and $accepted -ge 0 -and $accepted -le 5 -and
        (($null -eq $started -and $accepted -eq 0) -or
            ((Test-PrintInteger $started) -and $started -ge 1 -and $started -le 5 -and
                $started -ge $accepted -and $started -le ($accepted + 1)))
    if ((Test-PrintIdentity $record) -and $validProgress -and $record.outcome -is [string] -and
        ($record.outcome -ceq 'indeterminate' -or
            ($record.outcome -ceq 'spooler_accepted' -and $accepted -gt 0 -and $started -eq $accepted))) {
        return $record
    }
    # P64.34 could persist this exact record on an empty HTTP 200 response.
    # Move it atomically in the same profile while holding worker.lock.
    $legacyFields = @('station', 'ticket_id', 'attempt_id', 'accepted', 'outcome')
    $fieldNames = @($record.PSObject.Properties.Name)
    if ($record -is [pscustomobject] -and $fieldNames.Count -eq $legacyFields.Count -and
        @($legacyFields | Where-Object { $_ -cnotin $fieldNames }).Count -eq 0 -and
        $null -eq $record.station -and $null -eq $record.ticket_id -and $null -eq $record.attempt_id -and
        (Test-PrintInteger $record.accepted) -and $record.accepted -eq 0 -and
        $record.outcome -ceq 'indeterminate') {
        $archive = Join-Path $root ("pending.invalid." + [guid]::NewGuid().ToString('N') + '.json')
        [IO.File]::Move($pendingPath, $archive)
        Write-AgentStatus ('Pendência vazia legada arquivada: ' + [IO.Path]::GetFileName($archive))
        Write-Warning 'Pendência vazia legada arquivada sem confirmação ao Apollo.'
        return
    }
    throw 'pending.json inválido preservado. Confira o Apollo, a fila e o papel antes de retomar.'
}

function Read-ApolloJsonText($reply) {
    # JSON from Apollo is UTF-8 even when Content-Type omits charset.
    # Windows PowerShell 5.1 may already have decoded Content using another encoding.
    $utf8 = New-Object System.Text.UTF8Encoding($false, $true)
    return $utf8.GetString($reply.RawContentStream.ToArray()).TrimStart([char]0xFEFF).Trim()
}

function Invoke-AgentRequest([string]$uri, [string]$body, [string]$operation) {
    try {
        return Invoke-WebRequest @request -ContentType 'application/json; charset=utf-8' -Body $body -Uri $uri
    } catch {
        $response = $_.Exception.Response
        if ($null -ne $response) {
            $code = [int]$response.StatusCode
            Write-AgentStatus "$operation recusada: HTTP $code."
            if ($code -ge 400 -and $code -lt 500 -and $code -notin 408, 429) {
                throw "$operation recusada (HTTP $code). Confira vínculo, fila e tentativa pendente."
            }
            Write-Warning "$operation falhou (HTTP $code). O agente tentará novamente."
        } else {
            $kind = $_.Exception.GetType().Name
            Write-AgentStatus "$operation falhou na comunicação ($kind)."
            Write-Warning "$operation falhou na comunicação com o Apollo. O agente tentará novamente."
        }
    }
}

function Assert-Origin([uri]$origin) {
    if (!$origin.IsAbsoluteUri -or $origin.Scheme -ne 'https' -or $origin.AbsolutePath -ne '/' -or
        $origin.UserInfo -or $origin.Query -or $origin.Fragment) {
        throw 'Informe a origem HTTPS autorizada do Apollo.'
    }
}

try {
    Add-Type -AssemblyName System.Drawing
    if ($Pair) {
        Assert-Origin $Server
        if ((Test-Path $configPath) -or (Test-Path $pendingPath)) {
            throw 'Terminal já configurado. Revogue o vínculo e confira o trabalho pendente antes de parear novamente.'
        }
        if ([string]::IsNullOrWhiteSpace($Queue) -or $Queue -cnotin [Drawing.Printing.PrinterSettings]::InstalledPrinters) {
            throw 'Informe o nome exato de uma fila Windows instalada.'
        }
        if ($ReceiptProfile -eq 'epson-tm-t20x' -and $PaperWidthMm -ne 80) { throw 'TM-T20X requer bobina de 80 mm.' }
        if ($null -eq $PairCredential) { $PairCredential = Read-Host 'Credencial única do terminal Apollo' -AsSecureString }
        Write-State $configPath @{ server = $Server.GetLeftPart('Authority'); queue = $Queue; paperWidthMm = $PaperWidthMm; receiptProfile = $ReceiptProfile; secret = ($PairCredential | ConvertFrom-SecureString) }
        Write-Output 'Terminal configurado. Execute o script sem argumentos para iniciar.'
        return
    }

    Add-Type -Path (Join-Path $PSScriptRoot 'ApolloAgentReceipt.cs') -ReferencedAssemblies System.Drawing
    $config = Get-Content -LiteralPath $configPath -Raw -Encoding UTF8 | ConvertFrom-Json
    Assert-Origin ([uri]$config.server)
    $paperWidth = if ($null -eq $config.paperWidthMm) { 80 } else { [int]$config.paperWidthMm }
    if ($paperWidth -notin 58, 80) { throw 'Largura inválida no perfil da impressora.' }
    if ($UpdateReceipt) {
        if (Test-Path -LiteralPath $pendingPath) { throw 'Confira o trabalho pendente antes de alterar o perfil de impressão.' }
        if ($ReceiptProfile -eq 'epson-tm-t20x' -and $paperWidth -ne 80) { throw 'TM-T20X requer bobina de 80 mm.' }
        $config | Add-Member -NotePropertyName receiptProfile -NotePropertyValue $ReceiptProfile -Force
        Write-State $configPath $config
        Write-Output 'Perfil de impressão atualizado. As preferências do driver Windows foram preservadas.'
        return
    }
    $selectedReceipt = if ($null -eq $config.receiptProfile) { 'generic' } else { [string]$config.receiptProfile }
    if ($selectedReceipt -notin 'generic', 'epson-tm-t20x' -or ($selectedReceipt -eq 'epson-tm-t20x' -and $paperWidth -ne 80)) {
        throw 'Perfil de impressão inválido.'
    }
    if ($TestPrint) {
        if (Test-Path -LiteralPath $pendingPath) { throw 'Confira a pendência antes de imprimir uma amostra.' }
        [string[]]$sample = @('VIA 1/1', 'APOLLO · AMOSTRA', 'Mesa de teste', 'Pedido fictício', '1x Limonada',
            'OBS: AÇÃO, LIMÃO, PORÇÃO, AÇÚCAR, CAFÉ, R$ 8,00 — TESTE')
        if ($selectedReceipt -eq 'epson-tm-t20x') {
            [ApolloAgentReceipt]::SubmitEpsonTmT20X($config.queue, $sample, 'Apollo — amostra')
        } else {
            [ApolloAgentReceipt]::Submit($config.queue, $sample, 'Apollo — amostra', $paperWidth)
        }
        Write-AgentStatus 'Amostra aceita pelo spooler. Confira o papel.'
        return
    }
    $secure = ConvertTo-SecureString $config.secret
    $credential = [Net.NetworkCredential]::new('', $secure).Password
    $request = @{ Method='Post'; Headers=@{ Authorization="Bearer $credential" }; TimeoutSec=10; MaximumRedirection=0; UseBasicParsing=$true }
    $poll = @{ queue = $config.queue; protocol_version = 1; powershell_version = $PSVersionTable.PSVersion.ToString() } | ConvertTo-Json
    Write-AgentStatus 'Agente iniciado.'
    Write-Output 'Apollo Print Agent em execução. Ctrl+C encerra.'
    while ($true) {
        if (Test-Path -LiteralPath $stopPath) {
            Remove-Item -LiteralPath $stopPath
            Write-AgentStatus 'Agente encerrado por solicitação local.'
            return
        }
        if (Test-Path -LiteralPath $pendingPath) {
            $pending = Read-PendingPrint
            if ($null -eq $pending) { continue }
            $body = @{ attempt_id = $pending.attempt_id; station = $pending.station; outcome = $pending.outcome } | ConvertTo-Json
            $ticket = [uri]::EscapeDataString($pending.ticket_id)
            $reply = Invoke-AgentRequest "$($config.server)/api/print-agents/jobs/$ticket/result" $body 'Confirmação'
            if ($null -ne $reply) {
                if ($reply.StatusCode -ne 200) { throw 'Resposta inesperada ao confirmar. Pendência preservada.' }
                $content = (Read-ApolloJsonText $reply)
                if (!$content.StartsWith('{')) { throw 'Confirmação inválida. Pendência preservada.' }
                $confirmation = ConvertFrom-Json -InputObject $content
                if ($confirmation.ok -isnot [bool] -or !$confirmation.ok) {
                    throw 'Confirmação inválida. Pendência preservada.'
                }
                Remove-Item -LiteralPath $pendingPath
                continue
            }
            Start-Sleep -Seconds 4
            continue
        }

        $reply = Invoke-AgentRequest "$($config.server)/api/print-agents/jobs/next" $poll 'Consulta'
        if ($null -eq $reply -or $reply.StatusCode -eq 204) {
            Start-Sleep -Seconds 4
            continue
        }
        if ($reply.StatusCode -ne 200) { throw 'Resposta HTTP inesperada na consulta de impressão.' }
        $content = (Read-ApolloJsonText $reply)
        if (!$content -or $content -ceq 'null') {
            Start-Sleep -Seconds 4
            continue
        }
        if (!$content.StartsWith('{')) { throw 'Resposta inválida na consulta: esperado um objeto de impressão.' }
        $job = ConvertFrom-Json -InputObject $content
        if (!(Test-PrintIdentity $job) -or $job.queue -isnot [string] -or $job.queue -cne $config.queue -or
            !(Test-PrintInteger $job.copies) -or $job.copies -lt 1 -or $job.copies -gt 5 -or
            $job.lines -isnot [array] -or $job.lines.Count -eq 0 -or
            @($job.lines | Where-Object { $_ -isnot [string] }).Count -ne 0) {
            throw 'Resposta de impressão incompleta ou incompatível. Confira a tentativa no Apollo.'
        }

        $pending = @{ ticket_id=$job.ticket_id; attempt_id=$job.attempt_id; station=$job.station; outcome='indeterminate'; accepted=0 }
        Write-State $pendingPath $pending
        for ($copy = 1; $copy -le $job.copies; $copy++) {
            $pending.started = $copy
            Write-State $pendingPath $pending
            $lines = @("VIA $copy/$($job.copies)") + @($job.lines)
            $documentName = "Apollo $($job.attempt_id) $copy"
            try {
                if ($selectedReceipt -eq 'epson-tm-t20x') {
                    [ApolloAgentReceipt]::SubmitEpsonTmT20X($config.queue, [string[]]$lines, $documentName)
                } else {
                    [ApolloAgentReceipt]::Submit($config.queue, [string[]]$lines, $documentName, $paperWidth)
                }
            } catch {
                Write-AgentStatus 'Impressão indeterminada; confira spooler e papel.'
                Write-Warning 'Resultado indeterminado. Confira a fila e o papel antes de reenviar.'
                break
            }
            $pending.accepted = $copy
            if ($copy -eq $job.copies) { $pending.outcome = 'spooler_accepted' }
            Write-State $pendingPath $pending
        }
    }
} catch {
    Write-AgentStatus 'Agente interrompido. Verifique vínculo, fila e configuração.'
    throw
} finally {
    $gate.Dispose()
}
