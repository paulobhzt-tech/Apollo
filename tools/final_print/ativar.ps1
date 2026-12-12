#requires -Version 5.1
$ErrorActionPreference = 'Stop'
$ProgressPreference = 'SilentlyContinue'
$origin = 'https://final.apollo-pdv.com'
$queue = 'EPSON TM-T20X Receipt'
$version = '3.0.1-print-native-p64.38.1-e0687a6b574d'
$base = Join-Path $env:LOCALAPPDATA 'ApolloPrintAgent'
$bin = Join-Path $base "versions\$version"
$manager = Join-Path $bin 'ApolloPrintManager.exe'
$worker = Join-Path $bin 'ApolloPrintWorker.exe'
$keys = @('cozinha','bar')
$ids = @{
    cozinha='3bbbc0e3-6be8-4546-a943-b822d6c1c867'
    bar='c55169ad-6ff4-4859-bc45-e52c4a34e3d2'
    churrasqueira='f70f0226-16cc-46b5-9155-35d86d99c693'
    forno='78d77ca0-aa75-45a1-9d87-3a28e9fc42c0'
}
$script:reason = 'Falha na verificacao local'
$log = Join-Path ([IO.Path]::GetTempPath()) ("Apollo-impressao-"+[guid]::NewGuid().ToString('N')+'.txt')
function Note([string]$text) {
    Write-Host $text
    [IO.File]::AppendAllText($log,((Get-Date -Format s)+' '+$text+[Environment]::NewLine))
}
function Verify($ok,[string]$message) {
    if (!$ok) { $script:reason=$message; throw 'BLOQUEADO' }
}
function Confirm-Local([string]$question,[string]$word) {
    Verify ((Read-Host "$question Digite $word") -ceq $word) 'Conferencia presencial nao confirmada'
}
function Request-Final([string]$path,$body=$null,[string]$bearer='') {
    $previous=$script:reason
    $method=if ($null -eq $body) {'GET'} else {'POST'}
    $route=$path -replace '/kds/tickets/[^/]+/','/kds/tickets/.../'
    $script:reason="$method $route - falha HTTPS, TLS, DNS ou tempo limite"
    $req=[Net.Http.HttpRequestMessage]::new([Net.Http.HttpMethod]::new($method),$origin+$path)
    $res=$null
    try {
        if ($bearer) { $req.Headers.Authorization=[Net.Http.Headers.AuthenticationHeaderValue]::new('Bearer',$bearer) }
        if ($method -eq 'POST') {
            $req.Content=[Net.Http.StringContent]::new((ConvertTo-Json -InputObject $body -Depth 6 -Compress),[Text.Encoding]::UTF8,'application/json')
        }
        $res=$http.SendAsync($req).GetAwaiter().GetResult()
        $status=[int]$res.StatusCode
        Note "$method $route HTTP $status"
        Verify $res.IsSuccessStatusCode "$method $route HTTP $status. Sem repeticao automatica."
        $script:reason="$method $route - leitura do corpo HTTP"
        $raw=$res.Content.ReadAsStringAsync().GetAwaiter().GetResult()
        if ($method -eq 'GET') {
            Verify (![string]::IsNullOrWhiteSpace($raw)) "GET $route - corpo vazio"
            if ($path -match '^/api/(products|printers|print-agents|environments|print/(queue|recent|unresolved)|kds/tickets)(\?|$)') {
                Verify ($raw.TrimStart().StartsWith('[')) "GET $route - lista esperada"
            }
        }
        if ($raw) {
            $script:reason="$method $route - conversao JSON ($($raw.Length) caracteres)"
            $parsed=ConvertFrom-Json -InputObject $raw -ErrorAction Stop
            $script:reason="$method $route - processamento da resposta"
            foreach ($entry in $parsed) { $entry }
        }
        $script:reason=$previous
    } finally {
        if ($res) { $res.Dispose() }
        $req.Dispose()
    }
}
function Connect-Final {
    $user=Read-Host 'Usuario administrador do Apollo Final'
    $password=Read-Host 'Senha Apollo (entrada oculta)' -AsSecureString
    try {
        $challenge=Request-Final '/api/auth/login' @{username=$user;password=([Net.NetworkCredential]::new('',$password)).Password}
    } finally { $password.Dispose() }
    Verify ($challenge.mfa -ceq 'challenge') 'Desafio TOTP existente indisponivel. Nenhuma alteracao de MFA.'
    $code=Read-Host 'Codigo atual do Authenticator (entrada oculta)' -AsSecureString
    try {
        $login=Request-Final '/api/auth/mfa/challenge' @{method='totp';code=([Net.NetworkCredential]::new('',$code)).Password}
    } finally { $code.Dispose() }
    Verify ($login.employee.role -eq 'admin') 'Acesso administrativo nao confirmado'
}
function Check-Queue {
    $script:reason='Verifique spooler, fila Epson e trabalhos pendentes'
    Verify ((Get-Service Spooler).Status -eq 'Running') 'Spooler parado'
    $p=Get-Printer -Name $queue
    Verify ($p.Name -ceq $queue -and $p.PrinterStatus -eq 'Normal' -and $p.DriverName -match 'EPSON') 'Fila Epson ausente, ocupada ou driver divergente'
    Verify (@(Get-PrintJob -PrinterName $queue).Count -eq 0) 'Fila Epson com trabalho pendente. Nao limpe a fila.'
}
function Native([string]$action,[string]$name,[string]$extra='') {
    $script:reason="Gerenciador nativo: $action $name"
    if ($extra) { & $manager $action $name $extra | Out-Null }
    else { & $manager $action $name | Out-Null }
    Verify ($LASTEXITCODE -eq 0) "Gerenciador recusou $action $name"
    Note "Agente nativo $action $name OK"
}
function Folder([string]$key) { Join-Path $base "profiles\final-$key" }
function Read-Startup([string]$key) {
    # Missing Run value is normal before first pairing. Provider errors can
    # terminate Get-ItemPropertyValue even with SilentlyContinue in PS 5.1.
    $run=[Microsoft.Win32.Registry]::CurrentUser.OpenSubKey('Software\Microsoft\Windows\CurrentVersion\Run',$false)
    if ($null -eq $run) { return }
    try {
        $name="ApolloPrintNative-final-$key"
        if ($run.GetValueNames() -contains $name) {
            Verify ($run.GetValueKind($name) -eq 'String') "Tipo de autoinicio divergente: $key"
            $value=$run.GetValue($name,$null)
            Verify (![string]::IsNullOrWhiteSpace($value)) "Autoinicio vazio: $key"
            return $value
        }
    } finally { $run.Dispose() }
}
function Check-Profile([string]$key) {
    $script:reason="Consulta de autoinicio HKCU: final-$key"
    $existing=Read-Startup $key
    $script:reason="Inspecao do perfil local final-$key"
    $dir=Folder $key
    Verify (('"'+$worker+'" --profile final-'+$key).Length -le 260) "Caminho longo para autoinicio: $key"
    Verify (!$existing -or ($existing -ceq ('"'+$worker+'" --profile final-'+$key) -and (Test-Path (Join-Path $dir 'terminal.json')))) "Autoinicio existente divergente: $key"
    Verify (!(Test-Path (Join-Path $dir 'pending.json'))) "Pendencia local em $key. Preserve-a."
    Verify (!(Test-Path (Join-Path $dir 'stop.request'))) "Parada em curso em $key"
    if (Test-Path $dir) {
        Verify (!((Get-Item $dir).Attributes -band [IO.FileAttributes]::ReparsePoint)) 'Diretorio de perfil redirecionado'
    }
}
function Get-Plan([string]$key) {
    Check-Profile $key
    $script:reason="Conciliacao de cadastro e perfil final-$key"
    $dir=Folder $key
    $path=Join-Path $dir 'terminal.json'
    $pset=@($printers | Where-Object { $_.purpose -eq $key })
    $aset=@($agents | Where-Object { $_.station -eq $key -and $_.active })
    Verify ($pset.Count -le 1 -and $aset.Count -le 1) "Vinculos ambiguos em $key"
    $printer=$pset | Select-Object -First 1
    Verify (!@($agents | Where-Object { $_.active -and $_.name -eq "final-$key" -and $_.station -ne $key }).Count) "Nome de terminal em outro setor: $key"
    if ($printer) {
        Verify ($printer.id -and @($printers | Where-Object { $_.id -eq $printer.id }).Count -eq 1) "ID de impressora ambiguo: $key"
        Verify ($printer.active -and $printer.paper -eq '80mm' -and $printer.copies -eq 2 -and $printer.device_name -ceq $queue) "Impressora existente divergente em $key. Preservada."
    }
    if (Test-Path $path) {
        $cfg=[IO.File]::ReadAllText($path) | ConvertFrom-Json
        Verify ($printer -and $aset.Count -eq 1 -and $aset[0].printer_id -eq $printer.id -and $cfg.terminalId -eq $aset[0].id -and $cfg.printerId -eq $printer.id -and $cfg.station -ceq $key -and $cfg.server -ceq $origin -and $cfg.queue -ceq $queue -and $cfg.paperWidthMm -eq 80 -and $cfg.receiptProfile -eq 'epson-tm-t20x') "Perfil existente nao reconciliado em $key. Nao sobrescrito."
        Native status "final-$key"
    } else {
        Verify (!$aset.Count) "Terminal ativo sem perfil correspondente em $key. Nao sera duplicado."
    }
    return $printer
}
function Install-Link([string]$key,$printer) {
    $dir=Folder $key
    $path=Join-Path $dir 'terminal.json'
    if (Test-Path $path) { return }
    if (!$printer) {
        $printer=Request-Final '/api/printers' @{name="Epson Final - $key";purpose=$key;active=$true;copies=2;paper='80mm';device_name=$queue;economic=$false;ip=''}
    }
    Verify ($printer.id -and $printer.purpose -ceq $key -and $printer.device_name -ceq $queue -and $printer.copies -eq 2 -and $printer.paper -eq '80mm' -and $printer.active) "Cadastro divergente em $key"
    [void][IO.Directory]::CreateDirectory($dir)
    Check-Profile $key
    $tmp=Join-Path $dir ('link-'+[guid]::NewGuid().ToString('N')+'.tmp')
    $stream=[IO.File]::Open($tmp,'CreateNew','Write','None')
    try {
        $t=Request-Final '/api/print-agents' @{name="final-$key";printer_id=$printer.id}
        Verify ($t.station -ceq $key -and $t.printer_id -eq $printer.id -and $t.token -cmatch '^[0-9a-f]{32}\.[A-Za-z0-9_-]{43}$' -and $t.token.Split('.')[0] -ceq $t.id) "Pareamento divergente em $key"
        $script:reason="Falha ao proteger o perfil $key. Nao recrie o terminal."
        $clear=[Text.Encoding]::Unicode.GetBytes($t.token)
        try {
            $sealed=[Security.Cryptography.ProtectedData]::Protect($clear,$null,[Security.Cryptography.DataProtectionScope]::CurrentUser)
        } finally { [Array]::Clear($clear,0,$clear.Length) }
        $cfg=@{server=$origin;queue=$queue;paperWidthMm=80;receiptProfile='epson-tm-t20x';station=$key;terminalId=$t.id;printerId=$printer.id;secret=[BitConverter]::ToString($sealed).Replace('-','').ToLowerInvariant()}
        $data=[Text.Encoding]::UTF8.GetBytes(($cfg | ConvertTo-Json -Compress))
        $stream.Write($data,0,$data.Length)
        $stream.Flush($true)
    } finally { $stream.Dispose() }
    [IO.File]::Move($tmp,$path)
    $status=Request-Final '/api/print-agents/terminal/status' $null $t.token
    Verify ($status.configured -and $status.station -ceq $key -and $status.queue -ceq $queue -and $status.copies -eq 2 -and $status.paper -eq '80mm') "Status divergente em $key"
    Native status "final-$key"
}
function Read-FirstOrder {
    $script:reason='Conciliacao de fila, pedidos e tentativas'
    $tickets=@{}
    foreach ($path in @('/api/print/queue?stations=cozinha%2Cbar','/api/print/recent','/api/print/unresolved','/api/kds/tickets')) {
        $rows=@(Request-Final $path)
        if ($path -eq '/api/kds/tickets') { Verify ($rows.Count -lt 300) 'KDS possivelmente truncado' }
        if ($path -like '/api/print/queue*') { Verify ($rows.Count -lt 200) 'Fila possivelmente truncada' }
        if ($path -eq '/api/print/unresolved') { Verify ($rows.Count -lt 100) 'Tentativas possivelmente truncadas' }
        foreach ($t in $rows) {
            Verify (!@($t.print_attempts | Where-Object { $_.station -in $keys -and $_.state -in @('processing','indeterminate','spooler_accepted') }).Count) 'Tentativa em aberto. Conferir na Central sem repetir.'
            if ($path -like '/api/print/queue*') {
                Verify ($t.order_number -eq 1 -and $t.label -match '^Mesa\s+0?1(?:\s+\u00b7\s+.*)?$') 'Outro pedido na fila. Reconciliar antes do pareamento.'
            }
            if ($t.order_number -eq 1 -and $t.label -match '^Mesa\s+0?1(?:\s+\u00b7\s+.*)?$') {
                Verify ($t.id -match '^[A-Za-z0-9-]{1,80}$' -and $t.order_id) 'Ticket sem identificacao segura'
                if ($tickets.ContainsKey($t.id)) {
                    Verify ((ConvertTo-Json -InputObject $tickets[$t.id] -Depth 12 -Compress) -ceq (ConvertTo-Json -InputObject $t -Depth 12 -Compress)) 'Ticket mudou durante a leitura. Nenhum reenvio.'
                }
                $tickets[$t.id]=$t
            }
        }
    }
    $orders=@($tickets.Values | Select-Object -ExpandProperty order_id -Unique)
    Verify ($orders.Count -le 1) 'Mesa 1: pedidos homonimos. Conferir manualmente.'
    $seen=@{}
    foreach ($t in $tickets.Values) {
        Verify (!$t.cancelled_at -and $t.status -in @('novo','preparo','pronto')) 'Mesa 1 cancelada ou encerrada. Nao imprimir.'
        foreach ($key in @($t.items | Where-Object { $_.print_ticket -eq $true } | Select-Object -ExpandProperty station -Unique)) {
            Verify ($key -cin $keys -and !$seen[$key]) 'Setor ambiguo ou fora do escopo na Mesa 1'
            $seen[$key]=$true
            $attempts=@($t.print_attempts | Where-Object { $_.station -eq $key })
            if ($t.printed -contains $key -and $attempts.Count -eq 1 -and $attempts[0].state -eq 'operator_confirmed') {
                Note "Mesa 1 #1 $key ja confirmado. Sem repeticao."
                continue
            }
            Verify ($t.printed -notcontains $key -and !$attempts.Count) "Mesa 1 #1 $key tem historico de envio. Confira o papel e a tentativa na Central. Nenhuma liberacao automatica."
            $items=@($t.items | Where-Object { $_.station -ceq $key -and $_.print_ticket -eq $true })
            Verify ($items.Count -gt 0) 'Ticket sem itens elegiveis'
            [pscustomobject]@{Key=$key;Ticket=$t;Items=$items}
        }
    }
    if (!$tickets.Count) {
        Confirm-Local 'Mesa 1 #1 fora da consulta. Nao sera impressa. Somente se ja conciliada presencialmente:' 'CONCILIADA'
    } elseif (!$seen.Count) {
        Note 'Mesa 1 #1 sem itens elegiveis. Nenhum envio.'
    }
}
function Send-Paper([string[]]$lines,[string]$title) {
    [ApolloAgentReceipt]::SubmitEpsonTmT20X($queue,$lines,$title)
}
function Send-FirstOrder($part) {
    $key=$part.Key
    $t=$part.Ticket
    $id=$t.id
    $lines=@($key.ToUpperInvariant(),'Mesa 1','Pedido #1')
    foreach ($item in $part.Items) {
        $lines+="$($item.qty)x $($item.name)"
        foreach ($opt in $item.options) { $lines+=[string]$opt }
        if ($item.notes) { $lines+="OBS: $($item.notes)" }
    }
    Write-Host "Mesa 1 #1 - $key - $($part.Items.Count) itens elegiveis. Confira a previa termica na Central."
    Confirm-Local 'Somente se nada saiu e o pedido ainda e devido, autorize duas vias deste setor.' 'IMPRIMIR'
    Check-Queue
    $again=@(Read-FirstOrder | Where-Object { $_.Key -eq $key })
    Verify ($again.Count -eq 1 -and $again[0].Ticket.id -ceq $id -and
        (ConvertTo-Json -InputObject $again[0].Items -Depth 6 -Compress) -ceq (ConvertTo-Json -InputObject $part.Items -Depth 6 -Compress)) 'Pedido mudou, nao imprimir'
    $attempt=Request-Final "/api/kds/tickets/$id/print-attempt" @{station=$key;automatic=$false}
    Verify ($attempt.id -and $attempt.station -ceq $key -and $attempt.state -eq 'processing') 'Reserva invalida. Conferir a Central.'
    $outcome='indeterminate'
    try {
        foreach ($i in 1,2) {
            $script:reason='Envio incerto. Nao repetir. Verifique o papel e a fila.'
            Send-Paper (@("VIA $i/2")+$lines) "Apollo Final Mesa 1 $key $i"
        }
        Confirm-Local "Verifique duas vias completas e cortadas de $key. Se houver duvida, nao confirme." 'CONFERIDO'
        Check-Queue
        $outcome='operator_confirmed'
    } finally {
        $result=Request-Final "/api/kds/tickets/$id/print-result" @{station=$key;attempt_id=$attempt.id;outcome=$outcome}
        $script:reason='Resultado incerto. Consulte a Central e a fila. Nao repita o pedido.'
    }
    Verify ($result.printed -contains $key) 'Saida ainda nao confirmada pelo servidor'
    Note "Mesa 1 #1 $key - duas vias confirmadas presencialmente"
}
function Assert-Routes {
    $script:reason="Validacao de rotas do catalogo"
    $counts=@{cozinha=0;bar=0;off=0}
    $products=@(Request-Final '/api/products' | Where-Object { $_.code -like 'CONSUMER-*' })
    Verify ($products.Count -eq 207 -and @($products.id | Sort-Object -Unique).Count -eq 207) 'Lote de produtos divergente'
    foreach ($p in $products) {
        if ($p.station -cin $keys -and $p.print_ticket -is [bool] -and $p.print_ticket) { $counts[$p.station]++ }
        elseif ($p.station -ceq '' -and $p.print_ticket -is [bool] -and !$p.print_ticket) { $counts.off++ }
        else { Verify $false 'Setor ou print_ticket divergente' }
    }
    Verify ($counts.cozinha -eq 37 -and $counts.bar -eq 16 -and $counts.off -eq 154) 'Roteamento do catalogo divergente'
    Note 'Catalogo somente leitura: cozinha 37, bar 16, sem impressao 154'
}
function Is-Running([string]$key) {
    $lock=Join-Path (Folder $key) 'worker.lock'
    if (!(Test-Path $lock)) { return $false }
    try { [IO.File]::Open($lock,'Open','ReadWrite','None').Dispose(); return $false }
    catch [IO.IOException] { return $true }
}
function Wait-Heartbeat([string]$key,$prior) {
    for ($n=0;$n -lt 10;$n++) {
        Start-Sleep -Seconds 2
        $seen=Request-Final '/api/print/agent-stations'
        if ($seen.$key -and $seen.$key -ne $prior -and (Is-Running $key)) { return $seen.$key }
    }
    Verify $false "Sem novo contato do agente $key. Confira agent.log e a Central."
}
function Activate {
    $script:reason='Confira a instalacao nativa no usuario Windows homologado'
    Verify ($env:OS -eq 'Windows_NT' -and $PSVersionTable.PSVersion.Major -eq 5) 'Use Windows PowerShell 5.1'
    Verify ((Get-Content (Join-Path $bin 'VERSION.txt') -Raw).Trim() -ceq $version) 'Versao do agente divergente'
    # Official GitHub artifact 16325968992. Never install or replace components.
    $approved=@{
        'ApolloPrintManager.exe'='287bc46174cbc42bbfc85109876095d6521da49e0d119a0d6cc1cc850d5f4ce1'
        'ApolloPrintWorker.exe'='14ccceba4c11d56261a91a5dcdf0831ffa22a35943d44d9fe792121710c8eaa3'
        'ApolloPrintManager.exe.config'='2f7b6fa7dbc91afd915e7ffe2bcd3b0c9d0919a2e3859fd8a368c00cdf489d39'
        'ApolloPrintWorker.exe.config'='2f7b6fa7dbc91afd915e7ffe2bcd3b0c9d0919a2e3859fd8a368c00cdf489d39'
    }
    foreach ($file in $approved.Keys) {
        $digest=(Get-FileHash -LiteralPath (Join-Path $bin $file) -Algorithm SHA256).Hash
        Note "$file SHA256 $digest"
        Verify ($digest -eq $approved[$file]) "Componente divergente: $file. Instalacao preservada."
    }
    Check-Queue
    Note "Epson identificada: $queue"
    $build=Request-Final '/build-integrity.json'
    Verify ($build.commit -ceq '96b41ee8acfc375abadafba946e6bb1e3b60b71a') 'Candidata divergente'
    Verify ((Request-Final '/api/health/ready').status -eq 'ready') 'Final indisponivel'
    $script:reason='Componente Epson nativo ausente'
    Add-Type -AssemblyName System.Drawing
    $assembly=[Reflection.Assembly]::LoadFrom($manager)
    Verify ($assembly.GetType('ApolloAgentReceipt').GetMethod('SubmitEpsonTmT20X')) 'Perfil Epson indisponivel'
    Connect-Final
    $envs=@(Request-Final '/api/environments')
    Verify ($envs.Count -eq 4) 'Ambientes divergentes'
    foreach ($k in $ids.Keys) {
        Verify (@($envs | Where-Object { $_.key -ceq $k -and $_.id -ceq $ids[$k] -and $_.auto_print }).Count -eq 1) "Ambiente divergente: $k"
    }
    Assert-Routes
    $script:reason="Planejamento dos vinculos locais"
    $plans=@{}
    Confirm-Local 'Pause vendas, impressao automatica dos navegadores e cliques em Imprimir. Confirme fila vazia, bobina 80 mm, driver com uma copia e corte por documento.' 'PRONTO'
    $printers=@(Request-Final '/api/printers')
    $agents=@(Request-Final '/api/print-agents')
    $null=Request-Final '/api/print/agent-stations'
    Note "Cadastros: $($printers.Count) impressoras, $($agents.Count) terminais"
    Verify ($printers.Count -lt 100 -and $agents.Count -lt 200) 'Listagem de vinculos possivelmente truncada'
    Check-Queue
    foreach ($k in $keys) { $plans[$k]=Get-Plan $k }
    $parts=@(Read-FirstOrder)
    if ($parts.Count -gt 0) {
        foreach ($k in $keys) { Verify (!(Is-Running $k)) 'Agente Final ja em execucao. Reconciliar sem concorrencia.' }
    }
    foreach ($part in $parts) { Send-FirstOrder $part }
    Verify (@(Read-FirstOrder).Count -eq 0) 'Mesa 1 ainda pendente'
    Check-Queue
    foreach ($k in $keys) {
        $printers=@(Request-Final '/api/printers')
        $agents=@(Request-Final '/api/print-agents')
        Verify ($printers.Count -lt 100 -and $agents.Count -lt 200) 'Listagem de vinculos possivelmente truncada'
        $current=Get-Plan $k
        Verify ($current.id -ceq $plans[$k].id) "Cadastro alterado durante a conferencia: $k"
        $script:reason="Cadastro final-$k"
        Install-Link $k $current
    }
    $printers=@(Request-Final '/api/printers')
    $agents=@(Request-Final '/api/print-agents')
    foreach ($k in $keys) {
        $null=Get-Plan $k
        Verify ((Test-Path (Join-Path (Folder $k) 'terminal.json')) -and @($agents | Where-Object { $_.active -and $_.station -ceq $k }).Count -eq 1) "Vinculo nao confirmado: $k"
    }
    foreach ($k in $keys) {
        $before=Request-Final '/api/print/agent-stations'
        if (!(Is-Running $k)) { Native start "final-$k" }
        $first=Wait-Heartbeat $k $before.$k
        $null=Wait-Heartbeat $k $first
        Check-Profile $k
        Note "$k - dois contatos HTTPS autenticados"
    }
    foreach ($k in $keys) {
        $profileName="final-$k"
        Native autostart $profileName on
        $entry=Read-Startup $k
        Verify ($entry -ceq ('"'+$worker+'" --profile '+$profileName)) "Autoinicio divergente para $k"
    }
    Note 'Vinculos e autoinicio registrados. Confira os proximos tickets por setor e o retorno apos reconexao e login.'
}
Add-Type -AssemblyName System.Net.Http
Add-Type -AssemblyName System.Security
[Net.ServicePointManager]::SecurityProtocol=[Net.SecurityProtocolType]::Tls12
$handler=[Net.Http.HttpClientHandler]::new()
$handler.AllowAutoRedirect=$false
$http=[Net.Http.HttpClient]::new($handler)
$http.Timeout=[TimeSpan]::FromSeconds(25)
$http.DefaultRequestHeaders.Add('Origin',$origin)
$exitCode=1
try {
    Activate
    $exitCode=0
} catch {
    $failure="BLOQUEADO: $script:reason | tipo=$($_.Exception.GetBaseException().GetType().Name) linha=$($_.InvocationInfo.ScriptLineNumber)"
    try { Note $failure } catch { Write-Host $failure -ForegroundColor Red }
    Write-Host 'Nao reimprima. Preserve tentativas, pedidos e perfis. Verifique a ultima etapa registrada.'
} finally {
    if ($handler.CookieContainer.Count -gt 0) {
        try { $null=Request-Final '/api/auth/logout' @{} } catch { Write-Warning 'Encerramento da sessao temporaria nao confirmado.' }
    }
    $http.Dispose()
    Write-Host "Evidencia local: $log"
}
exit $exitCode
