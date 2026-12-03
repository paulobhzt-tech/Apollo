# Cobertura do executor

O executor reutiliza os cenários abaixo em réplica fictícia. A execução final de oito horas permanece pendente de máquina autorizada e persistente.

| Cenário | Evidência gerada pelo executor |
| --- | --- |
| Dois caixas e três garçons, mesas, comandas, KDS, estoque | `restaurant.log` registra pedidos, estoque, recibos offline e aceite simulado do spooler. |
| Pagamentos e conciliação | `cash-pairs.log` registra 50 requisições concorrentes, ID único por movimento e diferença por caixa. |
| Balcão, pagamentos mistos, estornos, reenvios | `evidence/p45-two-cashiers.json` registra vendas únicas, reenvios, devolução entre turnos e fechamento. |
| Interrupção de conexão e reinício | `events.jsonl` registra a parada controlada do backend, indisponibilidade confirmada da porta e retomada. |
| Backup e restauração | `p45-ledger-backup.json` e `p45-ledger-restore.json` registram o extrato, os IDs preservados e checksum. |
| Quitação autônoma, revogação e trilha de auditoria | Cobertura complementar em `test_partial_payment_integration.py`, `test_smart_sync_integration.py` e `test_physical_homologation.py`. A suíte não comprova repetição desses cenários durante oito horas. |

O modo smoke emite `smoke_passed`. O aceite prolongado precisa de `passed`, modo `8h`, pelo menos 28.800 segundos monotônicos, manifesto válido e revisão dos ciclos.
