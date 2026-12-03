# Epson TM-T20X na Espeteria

O proprietário informou a execução de um teste físico preliminar com PowerShell e `System.Drawing.Printing.PrintDocument` no ASUS S400CA, Core i5-3317U, 3,89 GB de RAM. Equipamento informado: Epson TM-T20X Receipt, driver `EPSON TM-T(203dpi) Receipt6`, porta `TMUSB001`, bobina de 80 mm, resolução de 203 dpi e largura útil de 72,196 mm.

| Critério do teste preliminar | Resultado informado |
| --- | --- |
| Primeira via impressa | Aprovado |
| Segunda via impressa | Aprovado |
| Corte automático da primeira via | Aprovado |
| Corte automático da segunda via | Aprovado |
| Texto legível | Aprovado |
| Valores alinhados | Aprovado |
| Texto sem cortes | Aprovado |
| Consumo de papel aceitável | Aprovado |

O perfil `epson-tm-t20x` limita a área ao menor valor entre a largura útil reportada pela fila e 284 centésimos de polegada, arredondados para baixo dos 72,196 mm observados. Mede texto e pagina em unidades físicas. O comprimento mínimo é 120 centésimos de polegada, aproximadamente 30,5 mm, e cresce com o conteúdo. Cada via tem nome e trabalho próprios no spooler. A configuração da fila e o corte automático no fim de cada trabalho ficam a cargo do driver Windows já configurado. O agente não grava preferências globais do driver.

No laboratório, configure duas vias na impressora vinculada no Apollo. Para um perfil de agente já pareado, pare apenas o agente experimental, confira trabalhos pendentes e execute:

```powershell
.\apollo-print-agent.ps1 -Profile EpsonLab -UpdateReceipt -ReceiptProfile epson-tm-t20x
.\apollo-print-agent.ps1 -Profile EpsonLab
```

No pareamento novo, use `-ReceiptProfile epson-tm-t20x -PaperWidthMm 80` com o nome exato da fila instalada e a origem HTTPS autorizada. Para voltar à paginação anterior, use `-UpdateReceipt -ReceiptProfile generic` com o agente parado e a fila conciliada. Nenhuma mudança é necessária no driver.

Os oito critérios aprovados pertencem ao teste preliminar relatado pelo proprietário. Para aceite do agente C# da candidata, confira duas vias físicas, os dois cortes, saída automática segregada de cozinha e bar, KDS, falta de papel, reinício com trabalho pendente e reconciliação no spooler. O status de aceite pelo spooler não certifica papel impresso. Em resultado indeterminado, confira a fila e o papel antes de autorizar reenvio.
