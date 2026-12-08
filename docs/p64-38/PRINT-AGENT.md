# Apollo Print Agent

O laboratório tinha um terminal ativo para cozinha sem campo `last_seen` e nenhum terminal no bar. A disponibilidade da API foi confirmada de forma independente. O teste Chromium validou pareamento, roteamento por setor e registro de aceitação pelo spooler por cliente de teste. A causa no computador físico segue em aberto.

No Windows, sob o mesmo usuário que instalou o agente, abra a pasta do Apollo Print Manager e execute:

```powershell
Get-Service Spooler
Get-Printer -Name 'Epson TM-T20X Receipt'
Test-NetConnection lab.apollo-pdv.com -Port 443
Invoke-RestMethod 'https://lab.apollo-pdv.com/api/health/ready'
.\ApolloPrintManager.exe status p6434-bar
.\ApolloPrintManager.exe status p6434-lab-cozinha
```

O comando `status` consulta o pareamento e indica se há pendência. Preserve os perfis e faça uma conferência do papel e da fila antes de migrar ou retomar. [Manual nativo](../p64-35/PRINT-AGENT-NATIVO.md)
