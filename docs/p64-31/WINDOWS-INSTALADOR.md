# Instalação experimental no Windows 11

## Artefatos de referência

| Pacote | Origem P64.30 | Verificação recuperada |
| --- | --- | --- |
| Instalador | [GitHub Actions](https://github.com/paulobhzt-tech/Apollo/actions/runs/46983985876/artifacts/15661278439) | SHA de origem `a2f76b38f811556a0de323e4226b5b2f77808159`, manifesto SHA-256 válido, Authenticode informado pelo CI como `NotSigned`. |
| Print Agent | [GitHub Actions](https://github.com/paulobhzt-tech/Apollo/actions/runs/46983985877/artifacts/15659298929) | Mesmo SHA de origem e manifesto SHA-256 válido para `Apollo-Print-Agent.zip`. |

Para validar a P64.31, obtenha do CI o executável e o pacote do agente vinculados ao SHA congelado. A execução física permanece pendente. Use um Windows 11 separado do caixa comercial ou uma VM dedicada com acesso autorizado às filas Epson. O fluxo em VM serve como ensaio de instalação. Registre a experiência física no equipamento quando disponível.

## Inventário e integridade

No PowerShell do laboratório, guarde as saídas em arquivo privado. Identifique a versão do Windows, os aplicativos Apollo, as tarefas automáticas, o servidor configurado e as portas. Se houver um Apollo comercial ou uma configuração apontando para o servidor comercial, use outro ambiente.

```powershell
$ErrorActionPreference = 'Stop'
Get-ComputerInfo -Property WindowsProductName,WindowsVersion,OsBuildNumber
Get-Process | Where-Object ProcessName -like '*Apollo*' | Select-Object ProcessName,Id
Get-Service | Where-Object { $_.Name -like '*Apollo*' -or $_.DisplayName -like '*Apollo*' }
Get-ScheduledTask | Where-Object TaskName -like '*Apollo*' | Select-Object TaskName,State
Get-NetTCPConnection -State Listen | Select-Object LocalAddress,LocalPort,OwningProcess
$settings = Join-Path $env:APPDATA 'Apollo PDV\config.json'
if (Test-Path -LiteralPath $settings) {
  (Get-Content -LiteralPath $settings -Raw | ConvertFrom-Json) | Select-Object serverUrl,startWithWindows
}
```

Carregue somente o instalador cujo SHA e assinatura atendem aos critérios de distribuição autorizados. Preencha os caminhos, o SHA e a impressão digital do certificado autorizado antes de executar.

```powershell
$sourceSha = '<SHA completo P64.31>'
$installerDir = 'C:\ApolloLab\installer'
$agentDir = 'C:\ApolloLab\agent\package'
$authorizedSigner = '<impressao digital do certificado autorizado>'

function Confirm-LabArtifact($Directory, $Name) {
  if ((Get-Content (Join-Path $Directory 'SOURCE.txt') -Raw).Trim() -ne $sourceSha) {
    throw "SHA de origem divergente em $Directory"
  }
  $escaped = [regex]::Escape($Name)
  $row = @(Get-Content (Join-Path $Directory 'SHA256SUMS.txt') |
    Where-Object { $_ -match "^[0-9a-fA-F]{64}\s+$escaped$" })
  if ($row.Count -ne 1) { throw "Entrada de integridade ausente ou ambigua para $Name" }
  $expected = ($row[0] -split '\s+')[0]
  $file = Join-Path $Directory $Name
  if ((Get-FileHash -LiteralPath $file -Algorithm SHA256).Hash -ne $expected) {
    throw "SHA-256 divergente para $Name"
  }
  Get-Item -LiteralPath $file
}

$setup = Confirm-LabArtifact $installerDir 'Apollo-PDV-Setup.exe'
$agent = Confirm-LabArtifact $agentDir 'Apollo-Print-Agent.zip'
$signature = Get-AuthenticodeSignature -LiteralPath $setup.FullName
$signature | Select-Object Status,StatusMessage
if ($signature.Status -ne 'Valid' -or $signature.SignerCertificate.Thumbprint -ne $authorizedSigner) {
  throw 'Assinatura do instalador pendente para homologacao fisica.'
}
```

Se a verificação retornar `NotSigned`, mantenha a instalação física pendente até haver executável assinado conforme a política autorizada. Mantenha SmartScreen, antivírus e as políticas de execução ativos.

## Execução e retorno

1. Confirme no manifesto do backend experimental o SHA esperado, a URL HTTPS privada e os dados fictícios. Confira também o destino do instalador. Tire um snapshot da VM ou exporte as configurações do perfil dedicado para local privado.
2. Instale em sessão limpa. Verifique destino, atalhos, abertura, versão e conexão apenas com o backend experimental. Registre edição do Windows, hash do binário, assinatura e identificador da evidência.
3. Vincule o agente experimental e instale a PWA pelo navegador. Teste uma venda fictícia, perda de conexão, reabertura, retomada e sincronização. Confira a fila e o recibo do servidor.
4. Atualize a partir de uma instalação experimental anterior e confirme que o perfil, os atalhos e as configurações de teste permanecem operacionais. Desinstale pelo Windows. Confira processos, atalhos e tarefas residuais. Reinstale e verifique se as configurações foram recuperadas conforme o comportamento observado.
5. Para rollback, encerre o Apollo e o agente e verifique trabalhos ainda pendentes. Restaure o snapshot experimental ou reinstale o artefato anterior previamente verificado e recupere a configuração experimental arquivada. Confirme versão anterior, conexão, login e uma operação fictícia. Não restaure os dados em um terminal comercial.
6. Registre as tentativas na central **Auditoria → Homologação física → Windows 11**. Para o agente e a saída em papel, siga o [procedimento Epson](IMPRESSAO-EPSON.md).
