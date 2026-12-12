#requires -Version 5.1
$ErrorActionPreference = 'Stop'
$ProgressPreference = 'SilentlyContinue'
$firstId='7436fc30-4ac2-4088-8e34-2bbce2d0dd32'
$secondId='afdffcc0-4258-4dbf-b40f-e3158fcfe36d'
$expected=@{}
$expected[$firstId]=3
$expected[$secondId]=1
$script:started=@()
$script:added=@()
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
    if ($method -eq 'POST') {
        Verify ($path -cin @('/api/auth/login','/api/auth/mfa/challenge','/api/auth/logout',"/api/kds/tickets/$firstId/print-attempt","/api/kds/tickets/$firstId/print-result","/api/kds/tickets/$secondId/print-attempt","/api/kds/tickets/$secondId/print-result","/api/kds/tickets/$script:barId/print-review" )) 'Gravacao fora do escopo'
    }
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
    Verify ($name -cin @('final-cozinha','final-bar') -and $action -cin @('status','start','stop','autostart')) 'Acao nativa invalida'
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
function Send-Paper([string[]]$lines,[string]$title) {
    [ApolloAgentReceipt]::SubmitEpsonTmT20X($queue,$lines,$title)
}
function Send-FirstOrder($part) {
    $key=$part.Key
    $t=$part.Ticket
    $id=$t.id
    $short=$id.Substring(0,8)
    $lines=@('COZINHA','Mesa 1','Pedido #1',"Ticket $short")
    foreach ($item in $part.Items) {
        $lines+="$($item.qty)x $($item.name)"
        foreach ($opt in $item.options) { $lines+=[string]$opt }
        if ($item.notes) { $lines+="OBS: $($item.notes)" }
    }
    Write-Host "Ticket $id"
    Write-Host "Mesa 1 #1 - $key - $($part.Items.Count) itens elegiveis. Confira a previa termica na Central."
    Confirm-Local 'Somente se nada saiu e o pedido ainda e devido, autorize duas vias deste setor.' "IMPRIMIR-$short"
    Check-Queue
    $again=@(Read-FirstOrder | Where-Object { $_.Ticket.id -ceq $id })
    Verify ($again.Count -eq 1 -and $again[0].Ticket.order_id -ceq $t.order_id -and
        (ConvertTo-Json -InputObject $again[0].Items -Depth 6 -Compress) -ceq (ConvertTo-Json -InputObject $part.Items -Depth 6 -Compress)) 'Pedido mudou, nao imprimir'
    $attempt=Request-Final "/api/kds/tickets/$id/print-attempt" @{station=$key;automatic=$false}
    Verify ($attempt.id -and $attempt.station -ceq $key -and $attempt.state -eq 'processing') 'Reserva invalida. Conferir a Central.'
    $outcome='indeterminate'
    try {
        $locked=@(Request-Final '/api/kds/tickets' | Where-Object { $_.id -ceq $id })
        Verify ($locked.Count -eq 1 -and !$locked[0].cancelled_at -and !$locked[0].printed -and @($locked[0].print_attempts).Count -eq 1 -and $locked[0].print_attempts[0].id -ceq $attempt.id -and $locked[0].print_attempts[0].state -eq 'processing' -and (ConvertTo-Json -InputObject $locked[0].items -Depth 10 -Compress) -ceq (ConvertTo-Json -InputObject $t.items -Depth 10 -Compress)) 'Reserva mudou'
        foreach ($i in 1,2) {
            $script:reason='Envio incerto. Nao repetir. Verifique o papel e a fila.'
            Send-Paper (@("VIA $i/2")+$lines) "Apollo Final Mesa 1 $short $i"
        }
        Confirm-Local "Verifique duas vias completas e cortadas de $key. Se houver duvida, nao confirme." "CONFERIDO-$short"
        Check-Queue
        $outcome='operator_confirmed'
    } finally {
        $result=Request-Final "/api/kds/tickets/$id/print-result" @{station=$key;attempt_id=$attempt.id;outcome=$outcome}
        $script:reason='Resultado incerto. Consulte a Central e a fila. Nao repita o pedido.'
    }
    Verify ($result.printed -contains $key) 'Saida ainda nao confirmada pelo servidor'
    Note "Mesa 1 #1 $id - duas vias confirmadas presencialmente"
}
function Read-FirstOrder {
    $script:reason='Conferencia do KDS e Central'
    $active=@(Request-Final '/api/kds/tickets')
    $recent=@(Request-Final '/api/print/recent')
    $unresolved=@(Request-Final '/api/print/unresolved')
    Verify ($active.Count -lt 300 -and $unresolved.Count -lt 100) 'Consulta truncada'
    $order=$null
    $found=@{}
    foreach ($row in ($active+$recent+$unresolved)) {
        if ($found.ContainsKey($row.id)) {
            Verify ((ConvertTo-Json -InputObject $row -Depth 12 -Compress) -ceq (ConvertTo-Json -InputObject $found[$row.id] -Depth 12 -Compress)) 'Ticket mudou entre consultas'
            continue
        }
        $found[$row.id]=$row
        if (!$expected.ContainsKey($row.id) -and !$row.cancelled_at -and $row.status -ne 'entregue') {
            foreach ($item in $row.items) {
                Verify (!$item.print_ticket -or $item.station -notin $keys -or $row.printed -contains $item.station) 'Outro ticket pendente. Nao iniciar agentes.'
            }
        }
        Verify (!@($row.print_attempts | Where-Object { $_.station -in $keys -and $_.state -ne 'operator_confirmed' }).Count) 'Tentativa posterior ou incerta. Confira a Central sem repetir.'
    }
    foreach ($id in @($firstId,$secondId)) {
        $t=$found[$id]
        Verify ($t -and $t.id -ceq $id -and $t.order_id -and $t.order_number -eq 1 -and $t.label -match '^Mesa\s+0?1(?:\s+\u00b7\s+.*)?$' -and $t.source -eq 'mesa') "Ticket ausente ou divergente $id"
        Verify (!$order -or $order -ceq $t.order_id) 'Pedidos distintos'
        $order=$t.order_id
        $items=@($t.items | Where-Object { $_.print_ticket -is [bool] -and $_.print_ticket })
        Verify ($items.Count -eq $expected[$id] -and !@($items | Where-Object { $_.station -cne 'cozinha' -or $_.qty -le 0 }).Count) "Itens divergentes $id"
        if ($t.printed -contains 'cozinha') {
            Verify (@($t.print_attempts).Count -eq 1 -and $t.print_attempts[0].station -ceq 'cozinha' -and $t.print_attempts[0].state -eq 'operator_confirmed') 'Marcacao sem confirmacao fisica unica'
            Note "$id confirmado. Sem reenvio."
            continue
        }
        Verify (!$t.printed -and !$t.print_attempts -and !$t.audit_events -and !$t.cancelled_at -and $t.status -in @('novo','preparo','pronto') -and @($active | Where-Object { $_.id -ceq $id }).Count -eq 1) "Historico ou estado inseguro $id"
        [pscustomobject]@{Ticket=$t;Key='cozinha';Items=$items}
    }
}
function Check-Links {
    $printers=@(Request-Final '/api/printers')
    $agents=@(Request-Final '/api/print-agents')
    Verify ($printers.Count -eq 2 -and $agents.Count -eq 2) 'Cadastros divergentes'
    foreach ($k in $keys) {
        Verify (Test-Path (Join-Path (Folder $k) 'terminal.json')) "Perfil ausente $k"
        $null=Get-Plan $k
        Verify (!(Is-Running $k)) "Agente $k ja ativo. Nao iniciar novamente."
    }
    $script:barAgent=($agents | Where-Object { $_.station -eq 'bar' }).id
}
function Check-Bar($baseline) {
    Confirm-Local 'Registre apenas o proximo pedido real com um item imprimivel do bar. Mantenha no KDS. Nao repita o pedido.' 'LANCADO'
    for ($n=0;$n -lt 12;$n++) {
        $rows=@(Request-Final '/api/kds/tickets')
        $new=@($rows | Where-Object { $_.id -notin $baseline -and @($_.items | Where-Object { $_.print_ticket }).Count })
        Verify ($rows.Count -lt 300 -and $new.Count -le 1) 'Movimento concorrente no KDS'
        if ($new.Count -eq 1 -and $new[0].printed -contains 'bar') { break }
        Start-Sleep -Seconds 3
    }
    Verify ($new.Count -eq 1) 'Pedido do bar nao identificado. Nao relancar.'
    $t=$new[0]
    $eligible=@($t.items | Where-Object { $_.print_ticket })
    Verify (@($t.print_attempts).Count -eq 1) 'Bar sem tentativa unica. Nao repetir.'
    $a=$t.print_attempts[0]
    Verify ($t.id -cmatch '^[a-f0-9-]{36}$' -and !$t.cancelled_at -and $eligible.Count -eq 1 -and $eligible[0].station -ceq 'bar' -and $t.printed -contains 'bar' -and @($t.print_attempts).Count -eq 1 -and $a.state -eq 'spooler_accepted' -and $a.station -eq 'bar' -and $a.actor_id -ceq "print-agent:$script:barAgent") 'Bar sem tentativa unica do terminal esperado'
    $script:barId=$t.id
    Confirm-Local "Bar pedido #$($t.order_number) ticket $script:barId. Confira exatamente duas vias cortadas, sem itens indevidos, na Central e no KDS." 'BAR-OK'
    Check-Queue
    $open=@(Request-Final '/api/print/unresolved' | Where-Object { $_.id -ceq $script:barId })
    Verify ($open.Count -eq 1 -and !$open[0].cancelled_at -and @($open[0].print_attempts).Count -eq 1 -and $open[0].print_attempts[0].id -ceq $a.id -and $open[0].print_attempts[0].state -eq 'spooler_accepted') 'Tentativa do bar mudou'
    $done=Request-Final "/api/kds/tickets/$script:barId/print-review" @{station='bar';attempt_id=$a.id;printed=$true}
    Verify ($done.id -ceq $script:barId -and $done.print_attempts[0].state -eq 'operator_confirmed' -and @($done.print_attempts).Count -eq 1) 'Bar sem confirmacao'
    Note "Bar $script:barId - duas vias confirmadas"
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
    Connect-Final
    $envs=@(Request-Final '/api/environments')
    Verify ($envs.Count -eq 4) 'Ambientes divergentes'
    foreach ($k in $ids.Keys) {
        Verify (@($envs | Where-Object { $_.key -ceq $k -and $_.id -ceq $ids[$k] -and $_.auto_print }).Count -eq 1) "Ambiente divergente: $k"
    }
    Add-Type -AssemblyName System.Drawing
    $assembly=[Reflection.Assembly]::LoadFrom($manager)
    Verify ($assembly.GetType('ApolloAgentReceipt').GetMethod('SubmitEpsonTmT20X')) 'Perfil Epson ausente'
    Confirm-Local 'Pause vendas e impressao nos navegadores. Confira Central, KDS, fila vazia, 80 mm, uma copia no driver e corte por documento.' 'PRONTO'
    Check-Links
    $parts=@(Read-FirstOrder)
    foreach ($part in $parts) { Send-FirstOrder $part }
    Verify (@(Read-FirstOrder).Count -eq 0) 'Cozinha ainda pendente'
    Confirm-Local 'Autorize ambos os agentes. Mantenha vendas pausadas ate o teste do bar. Verifique ausencia de outros pedidos desde o pareamento.' 'ATIVAR'
    Check-Links
    Check-Queue
    Verify (@(Read-FirstOrder).Count -eq 0) 'Pedidos mudaram'
    $baseline=@(Request-Final '/api/kds/tickets' | ForEach-Object { $_.id })
    foreach ($k in $keys) {
        $before=Request-Final '/api/print/agent-stations'
        Native start "final-$k"
        $script:started+=$k
        $first=Wait-Heartbeat $k $before.$k
        $null=Wait-Heartbeat $k $first
        Check-Profile $k
        Note "$k - dois contatos autenticados"
    }
    Verify (@(Read-FirstOrder).Count -eq 0) 'Movimento durante a partida'
    Check-Queue
    Check-Bar $baseline
    Verify (@(Read-FirstOrder).Count -eq 0) 'Pendencia apos teste'
    $logs=@{}
    foreach ($k in $keys) {
        $file=Join-Path (Folder $k) 'agent.log'
        $logs[$k]=@(Select-String -LiteralPath $file -SimpleMatch 'Sem resposta HTTP').Count
    }
    $choice=Read-Host 'Somente em janela segura com este PC isolavel, teste perda temporaria de internet. Digite TESTAR ou ADIAR'
    Verify ($choice -cin @('TESTAR','ADIAR')) 'Opcao invalida'
    if ($choice -ceq 'TESTAR') {
        Confirm-Local 'Interrompa apenas a internet deste PC por 30s e reconecte. Nao altere a rede da loja. Apos retornar digite' 'ONLINE'
    }
    $recovered=$choice -ceq 'TESTAR'
    foreach ($k in $keys) {
        $file=Join-Path (Folder $k) 'agent.log'
        if (@(Select-String -LiteralPath $file -SimpleMatch 'Sem resposta HTTP').Count -le $logs[$k]) { $recovered=$false }
        $before=Request-Final '/api/print/agent-stations'
        $first=Wait-Heartbeat $k $before.$k
        $null=Wait-Heartbeat $k $first
        Check-Profile $k
    }
    Note "Recuperacao com falha de transporte observada nos dois perfis e novos contatos: $recovered"
    Check-Queue
    Verify (@(Read-FirstOrder).Count -eq 0) 'Pendencia final'
    foreach ($k in $keys) {
        if (!(Read-Startup $k)) {
            Native autostart "final-$k" on
            $script:added+=$k
        }
        Verify ((Read-Startup $k) -ceq ('"'+$worker+'" --profile final-'+$k)) "Autoinicio divergente $k"
        Note "Autoinicio HKCU verificado final-$k"
    }
    Note 'Agentes ativos. Verifique inicio efetivo no proximo login Windows.'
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
    $script:reason='Outra instancia de impressao neste Windows'
    $mutex=[Threading.Mutex]::new($false,'Local\ApolloFinalPair')
    $owned=$mutex.WaitOne(0)
    Verify $owned $script:reason
    Activate
    $exitCode=0
} catch {
    $failure="BLOQUEADO: $script:reason | tipo=$($_.Exception.GetBaseException().GetType().Name) linha=$($_.InvocationInfo.ScriptLineNumber)"
    try { Note $failure } catch { Write-Host $failure -ForegroundColor Red }
    foreach ($k in $script:added) {
        try {
            if ((Read-Startup $k) -ceq ('"'+$worker+'" --profile final-'+$k)) { Native autostart "final-$k" off }
        } catch { Write-Warning "Confira autoinicio final-$k" }
    }
    foreach ($k in $script:started) {
        try { Native stop "final-$k" } catch { Write-Warning "Confira manualmente a parada de final-$k" }
    }
    Write-Host 'Nao reimprima. Preserve tentativas, pedidos e perfis. Verifique a ultima etapa registrada.'
} finally {
    if ($handler.CookieContainer.Count -gt 0) {
        try { $null=Request-Final '/api/auth/logout' @{} } catch { Write-Warning 'Encerramento da sessao temporaria nao confirmado.' }
    }
    if ($owned) { $mutex.ReleaseMutex() }
    if ($mutex) { $mutex.Dispose() }
    $http.Dispose()
    Write-Host "Evidencia local: $log"
}
exit $exitCode
