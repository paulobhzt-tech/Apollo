# Checkpoints P64.21

| Nº | Resultado observado | Evidência e recuperação |
| --- | --- | --- |
| 00 | Base descendente da P64.20.2, tag e bundle restaurado. | [Registro C0](evidencias/checkpoint-00.json) e [rollback](ROLLBACK.md). |
| 01 | 70 referências parciais e 6 bloqueadas. | [Matriz](MATRIZ-76-REFERENCIAS.md). |
| 02 | Capturas parciais da aplicação real. Interface integral pendente. | [Prévias](PREVIAS.md). |
| 03 | Recebimentos e descontos passam a exigir centavos inteiros por lançamento. | `7cf4b82`, `backend/lib/orders.py`, `backend/tests/test_counter_payment_unit.py`, `tests/e2e/p6421-payment-precision.spec.ts`. [Testes](TESTES-COMPLETOS.md). |
| 04 | Cobertura automatizada parcial, 1 venda e estoque 99 após restauração. | [Restauração](evidencias/restauracao.json). |
| 05 | Agente empacotado. Epson física, KDS e garçom em operação continuam pendentes. | [Impressão](IMPRESSAO-EPSON.md). |
| 06 | Cobertura automatizada parcial. | [Smart Sync](SMART-SYNC.md) e [segurança](SEGURANCA.md). |
| 07 | Restauração fictícia verificada. Destino externo pendente. | [Backup](BACKUP-RESTAURACAO.md). |
| 08 | Web com manifesto e instalador de teste em CI. | `6878ba3`, workflows Docker, Windows, agente e navegador. [Windows](HOMOLOGACAO-WINDOWS.md) e [mobile](HOMOLOGACAO-MOBILE.md). |
| 09 | Pré-verificação de 120,35 s aprovada, com quatro ciclos e 50 sessões. Ensaio de oito horas iniciado e com resultado integral pendente. | `6878ba3`, `7a75d71`, `tools/p6417-lab/`. [Ensaio](TESTE-OITO-HORAS.md). |
| 10 | VPS bloqueada. | [HostGator](VPS-HOSTGATOR.md). |
| 11 | Roteiro presencial preparado. | [Homologação física](HOMOLOGACAO-FISICA.md). |
| 12 | Consolidação parcial, liberação bloqueada. | [Relatório](RELATORIO-FINAL.md). |

Cada SHA da candidata pode ser recuperado a partir do histórico publicado ou dos bundles do workflow de empacotamento.
