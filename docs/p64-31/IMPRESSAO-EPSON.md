# Epson e Print Agent no laboratório

Use um Windows 11 experimental, filas de teste e o Print Agent do mesmo SHA do Apollo. Confira primeiro o [manifesto e a assinatura](WINDOWS-INSTALADOR.md). Registre modelo, driver, sistema operacional, bobina e fila. Use 80 mm e repita com 58 mm quando houver bobina e configuração compatíveis. Na Epson TM-T20X, confirme a fila e a porta reais no Windows. Use apenas parâmetros e credenciais do laboratório.

## Vincular e enviar

No Windows PowerShell em sessão do operador de teste, extraia o pacote validado. Cadastre filas distintas para cozinha e bar em **Configurações → Impressoras** e vincule um terminal experimental por fila. Configure impressão automática apenas no caminho a validar. As rotinas manuais da central e de caixa servem como ensaio separado de pré-conta, comprovante e fechamento.

```powershell
$server = 'https://apollo-lab.example'
$queue = '<nome exato da fila Epson de laboratorio>'
$profile = 'p6431-cozinha'
.\apollo-print-agent.ps1 -ListPrinters
Get-Printer | Select-Object Name,DriverName,PortName,PrinterStatus
.\apollo-print-agent.ps1 -Pair -Server $server -Queue $queue -PaperWidthMm 80 -Profile $profile
.\apollo-print-agent.ps1 -Profile $profile
```

Repita com o perfil e a fila do bar separados. Digite a credencial vinculada somente no prompt do agente. Para testar 58 mm, cadastre a bobina no Apollo e repita com `-PaperWidthMm 58`. Avance por **Auditoria → Homologação física → Epson, Corte e Duas vias**. Os botões da central enviam amostras pelo desktop ao driver. O ensaio do agente exige pedidos fictícios e inspeção dos registros da fila.

## Conferir cada etapa

| Etapa | Evidência a registrar |
| --- | --- |
| Trabalho criado | ID do ticket, setor, hora e estado na fila do Apollo. |
| Envio | Fila Windows, ID da tentativa, via e horário. |
| Aceite do spooler | Registro do agente para o trabalho, com retorno do Windows. |
| Impressão física | Foto legível do papel fictício e referência do operador conferente. |
| Corte | Foto ou vídeo indicando a separação física, com o driver configurado. |
| Duas vias | Dois envios identificados e duas folhas conferidas. |

1. Envie um ticket curto e um longo com acentos para cozinha e bar. Confira encaminhamento, largura, paginação e contraste. Valide o perfil econômico separadamente.
2. Use exemplos fictícios de pré-conta, comprovante e fechamento. Confirme a marca de reimpressão em cópia do comprovante. Compare a prévia do Apollo com a saída.
3. Registre dois trabalhos independentes em um ensaio de duas vias. Use o teste de corte com a opção configurada no driver. Diferencie o retorno de cada chamada da presença física da folha.
4. Retire o papel com um trabalho de teste separado. Registre estados da fila e do agente até a reposição e confira o papel. Repita com desconexão do equipamento e com perda da conexão ao Apollo após a aceitação da impressão. Ao restabelecer a ligação, confira se a confirmação pendente chegou sem reimprimir. Compare ID do ticket, tentativas e papéis.
5. Em uma tentativa de resultado incerto, confira a fila, o registro local e o papel antes de decidir por reenvio. Para encerrar, pare o agente experimental, revogue apenas seu vínculo e arquive o histórico do perfil dedicado.

Os ensaios físicos da P64.31 aguardam equipamento. O resultado da fila e o resultado no papel são registrados separadamente.
