#requires -Version 5.1
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Windows.Forms, System.Drawing
[Windows.Forms.Application]::EnableVisualStyles()
$agent = Join-Path $PSScriptRoot 'apollo-print-agent.ps1'
$task = Join-Path $PSScriptRoot 'apollo-print-agent-task.ps1'
$base = Join-Path $env:LOCALAPPDATA 'ApolloPrintAgent'
$form = New-Object Windows.Forms.Form
$form.Text = 'Configuração do Apollo Print Agent'
$form.StartPosition = 'CenterScreen'
$form.ClientSize = New-Object Drawing.Size(670, 468)
$form.MinimumSize = $form.Size

function Add-Control($type, $text, $left, $top, $width, $height) {
    $control = New-Object "Windows.Forms.$type"
    $control.Text = $text
    $control.SetBounds($left, $top, $width, $height)
    $form.Controls.Add($control)
    return $control
}
function Add-Field($type, $label, $top) {
    $null = Add-Control Label $label 16 ($top + 3) 158 23
    Add-Control $type '' 175 $top 478 25
}
$profile = Add-Field ComboBox 'Perfil / setor' 15
$profile.Items.AddRange(@('p6434-lab-cozinha', 'p6434-lab-bar', 'cozinha', 'bar', 'default'))
$profile.SelectedIndex = 0
$server = Add-Field TextBox 'Servidor HTTPS' 47
$queue = Add-Field ComboBox 'Impressora do Windows' 79
$queue.DropDownStyle = 'DropDownList'
$thermal = Add-Field ComboBox 'Perfil térmico · papel 80 mm' 111
$thermal.DropDownStyle = 'DropDownList'
$thermal.Items.AddRange(@('epson-tm-t20x','generic'))
$thermal.SelectedIndex = 0
$token = Add-Field TextBox 'Credencial do terminal' 143
$token.UseSystemPasswordChar = $true
$status = Add-Control TextBox '' 16 290 637 161
$status.Multiline = $true
$status.ReadOnly = $true
$status.ScrollBars = 'Vertical'
$status.Anchor = 'Left,Top,Right,Bottom'

function Get-ProfileDir {
    if ($profile.Text -cnotmatch '^[A-Za-z0-9_-]{1,40}$') { throw 'Informe um perfil sem espaços.' }
    if ($profile.Text -ceq 'default') { return $base }
    return Join-Path (Join-Path $base 'profiles') $profile.Text
}
function Test-Running($dir) {
    $lock = Join-Path $dir 'worker.lock'
    if (!(Test-Path -LiteralPath $lock)) { return $false }
    try { [IO.File]::Open($lock, 'Open', 'ReadWrite', 'None').Dispose(); return $false }
    catch [IO.IOException] { return $true }
}
function Load-Printers {
    $selected = $queue.Text
    $queue.Items.Clear()
    foreach ($printer in [Drawing.Printing.PrinterSettings]::InstalledPrinters) { [void]$queue.Items.Add($printer) }
    if ($queue.Items.Contains($selected)) { $queue.SelectedItem = $selected }
    elseif ($queue.Items.Count -gt 0) { $queue.SelectedIndex = 0 }
}
function Load-Profile {
    $path = Join-Path (Get-ProfileDir) 'terminal.json'
    $token.Clear()
    $server.Clear()
    if (!(Test-Path -LiteralPath $path)) { return }
    $cfg = Get-Content -LiteralPath $path -Raw -Encoding UTF8 | ConvertFrom-Json
    $server.Text = $cfg.server
    if ($queue.Items.Contains($cfg.queue)) { $queue.SelectedItem = $cfg.queue }
    else { $queue.SelectedIndex = -1 }
    if ($thermal.Items.Contains($cfg.receiptProfile)) { $thermal.SelectedItem = $cfg.receiptProfile }
}
function Get-Origin($raw) {
    $uri = [uri]$raw
    if (!$uri.IsAbsoluteUri -or $uri.Scheme -ne 'https' -or $uri.AbsolutePath -ne '/' -or $uri.UserInfo -or $uri.Query -or $uri.Fragment) {
        throw 'Informe somente a origem HTTPS do Apollo.'
    }
    return $uri.GetLeftPart('Authority')
}
function Show-Diagnostics {
    $dir = Get-ProfileDir
    $path = Join-Path $dir 'terminal.json'
    $pending = Join-Path $dir 'pending.json'
    $lines = @("Agente em execução: $(Test-Running $dir)")
    if (Test-Path -LiteralPath $pending) {
        try {
            $record = Get-Content -LiteralPath $pending -Raw -Encoding UTF8 | ConvertFrom-Json
            $lines += "Pendência: $($record.outcome) · ticket $($record.ticket_id) · tentativa $($record.attempt_id)"
        } catch { $lines += 'Pendência ilegível preservada.' }
    } else { $lines += 'Sem pendência local.' }
    if (Test-Path -LiteralPath $path) {
        $cfg = Get-Content -LiteralPath $path -Raw -Encoding UTF8 | ConvertFrom-Json
        $installed = $cfg.queue -cin @([Drawing.Printing.PrinterSettings]::InstalledPrinters)
        $lines += "Fila instalada: $installed · $($cfg.queue)"
        if ($installed) {
            $printer = Get-CimInstance Win32_Printer -ErrorAction SilentlyContinue | Where-Object Name -CEQ $cfg.queue | Select-Object -First 1
            if ($printer -and ($printer.WorkOffline -or $printer.PrinterStatus -eq 7)) { $lines += 'Fila reportada como offline pelo Windows.' }
        }
        try {
            $origin = Get-Origin $cfg.server
            $secret = [Net.NetworkCredential]::new('', (ConvertTo-SecureString $cfg.secret)).Password
            $header = @{ Authorization = "Bearer $secret" }
            $remote = Invoke-RestMethod -UseBasicParsing -MaximumRedirection 0 -TimeoutSec 5 -Headers $header -Uri "$origin/api/print-agents/terminal/status"
            $lines += "Servidor autenticado · setor $($remote.station) · $($remote.paper) · $($remote.copies) via(s) no PDV"
            $lines += "Fila no PDV: $($remote.queue) · cadastro ativo: $($remote.configured)"
            $lines += "Última consulta: $($remote.last_seen)"
        } catch { $lines += "Servidor: $($_.Exception.Message)" }
    } else { $lines += 'Perfil sem pareamento.' }
    $status.Lines = $lines
}
function Add-Action($text, $left, $top, $handler) {
    $button = Add-Control Button $text $left $top 154 33
    $button.Tag = $handler
    $button.Add_Click({
        param($sender, $eventArgs)
        try { & $sender.Tag } catch { $status.Text = $_.Exception.Message }
    })
}
Add-Action 'Setores e vias no PDV' 16 182 { Start-Process ((Get-Origin $server.Text) + '/config') }
Add-Action 'Atualizar impressoras' 177 182 { Load-Printers }
Add-Action 'Parear terminal' 338 182 {
    if (!$token.Text -or !$queue.Text) { throw 'Escolha a fila e informe a credencial gerada no PDV.' }
    $secure = ConvertTo-SecureString $token.Text -AsPlainText -Force
    $token.Clear()
    try {
        & $agent -Pair -Server (Get-Origin $server.Text) -Queue $queue.Text -PaperWidthMm 80 -ReceiptProfile $thermal.Text -PairCredential $secure -Profile $profile.Text | Out-Null
    } finally { $secure.Dispose() }
    Show-Diagnostics
}
Add-Action 'Testar impressão' 499 182 {
    if ([Windows.Forms.MessageBox]::Show('Enviar uma amostra à fila deste perfil?', 'Confirmação', 'YesNo') -ne 'Yes') { return }
    & $agent -TestPrint -Profile $profile.Text
    $status.Text = 'Amostra aceita pelo spooler. Confira papel e corte.'
}
Add-Action 'Iniciar' 16 221 {
    $dir = Get-ProfileDir
    if (!(Test-Path -LiteralPath (Join-Path $dir 'terminal.json'))) { throw 'Pareie este perfil antes de iniciar.' }
    if (Test-Running $dir) { throw 'O agente deste perfil já está ativo.' }
    $stop = Join-Path $dir 'stop.request'
    if (Test-Path -LiteralPath $stop) { Remove-Item -LiteralPath $stop }
    Start-Process (Join-Path $PSHOME 'powershell.exe') -ArgumentList ('-NoProfile -NonInteractive -File "{0}" -Profile "{1}"' -f $agent,$profile.Text) -WindowStyle Hidden
    $status.Text = 'Inicialização solicitada. Confira o diagnóstico.'
}
Add-Action 'Encerrar com segurança' 177 221 {
    $dir = Get-ProfileDir
    if (!(Test-Running $dir)) { throw 'Nenhum agente ativo neste perfil.' }
    New-Item -ItemType File -Path (Join-Path $dir 'stop.request') -Force | Out-Null
    $status.Text = 'Encerramento solicitado. Aguarde a conclusão ou gravação do estado atual.'
}
Add-Action 'Diagnóstico' 338 221 { Show-Diagnostics }
Add-Action 'Abrir log' 499 221 {
    $path = Join-Path (Get-ProfileDir) 'agent.log'
    if (!(Test-Path -LiteralPath $path)) { throw 'O perfil ainda não tem log.' }
    Start-Process notepad.exe -ArgumentList ('"{0}"' -f $path)
}
Add-Action 'Configurar autoinício' 16 255 {
    & $task -Action Register -Profile $profile.Text | Out-Null
    $status.Text = 'Autoinício registrado para este usuário Windows.'
}
Add-Action 'Remover autoinício' 177 255 {
    if (Test-Running (Get-ProfileDir)) { throw 'Encerre o agente e confirme que parou.' }
    & $task -Action Remove -Profile $profile.Text
    $status.Text = 'Autoinício removido.'
}
Add-Action 'Salvar perfil térmico' 338 255 {
    & $agent -UpdateReceipt -ReceiptProfile $thermal.Text -Profile $profile.Text | Out-Null
    $status.Text = 'Perfil térmico atualizado.'
}
$profile.Add_SelectedIndexChanged({ try { Load-Profile } catch { $status.Text = $_.Exception.Message } })
Load-Printers
Load-Profile
[void]$form.ShowDialog()
