# Print Agent e Epson

Diagnóstico fornecido pelo proprietário de 09/12/2026. PowerShell 5.1, ApolloPrintWorker PID 11496 às 23:01:18, Epson TM-T20X Receipt em estado Normal na TMUSB001, spooler Running e fila principal vazia. Perfil `p64383-nativo-cozinha`, terminal autorizado, pendência False, HTTPS acessível com 401 sem credencial e TLS SystemDefault.

O agente informado é `3.0.1-print-native-p64.38.1-e0687a6b574d`. A comparação Git comprovou equivalência dos fontes executáveis E0687, SHA técnico e ponto de retomada. O ZIP oficial e os hashes internos foram verificados nesta sessão. A comparação do binário e dos componentes efetivamente instalados aguarda coleta no Windows.

Preservar as filas **EPSON TM-T20X Receipt** e **Apollo QA P64381 Epson TM-T20X**. Usar a primeira com o terminal vinculado e manter o agente e o pareamento atuais. A revogação de homologação aplica-se a um terminal descartável. Autoinício, continuidade DPAPI e preservação de pendências têm evidência de CI, com confirmação complementar na máquina física.

O manifesto marca o binário como `NotSigned`. Para distribuição comercial, vincular o executável a um manifesto SHA-256 obtido de fonte autorizada, assinar com certificado Authenticode autorizado e carimbo de tempo, verificar cadeia e assinatura na política Windows e testar o pacote assinado em ambiente descartável. A instalação funcional atual fica preservada. [Artefato](https://github.com/paulobhzt-tech/Apollo/actions/runs/48387470377/artifacts/16325968992)
