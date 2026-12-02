# P64.30 — homologação experimental

Base recuperada e publicada em `9f985ba3a5f386d7ec278b5918883fa61de7fe4a`. A situação operacional permanece bloqueada até o aceite físico, a recuperação das referências, a validação de toda a matriz visual e o ensaio real de oito horas.

| Frente | Alteração ou evidência |
| --- | --- |
| Atendimento | Cabeçalho de mesa recolhível por operador. F3, rascunho, pagamento e envio continuam acessíveis. |
| Caixa e pagamentos | Estorno no turno compartilhado que desembolsou e preservação do histórico original. A proteção de PIX manual e a divisão por cotas foram preservadas. |
| Estoque | Transação do lote de produção, custo e rendimento em réplica MongoDB. |
| KDS | Reenvio concorrente da mesma transição e preservação do status de entrega em corrida com o KDS. |
| Smart Sync / Access | Regressões de cadastro, revogação e jornada. Aceite dos fluxos físicos e Garçom Mobile pendente. |
| Central física | 21 cenários, versão do equipamento, resultado esperado e exportação por SHA. |
| Windows e Epson | Runner experimental usa loopback. Aceite do Windows Server e spooler têm escopos distintos do Windows 11 e Epson físicos. |
| Docker e Web/PWA | Pipeline experimental cria imagem portátil, manifesto, build Web/PWA e bundle Git restaurável. |
| Backup e VPS | CI usa banco e destino SFTP fictícios. Operação do destino independente, RPO, RTO e VPS aguardam acesso autorizado. |

O [roteiro de VPS](../p64-29/VPS-HOMOLOGACAO.md) descreve auditoria, instalação, atualização e rollback do laboratório. Use os digests do pacote P64.30, a imagem de rollback P64.29 e o SHA da execução. A [ordem dos testes físicos](../p64-29/HOMOLOGACAO-FISICA.md) começa na central Auditoria → Homologação física. Registre cada decisão manualmente e confira as vias e o corte no papel.

### Estabilidade

O [artefato P64.27](https://github.com/paulobhzt-tech/Apollo/actions/runs/46965721189) recuperado pertence a quatro patamares de 30 segundos. O processo longo e os logs completos do host original continuam indisponíveis. A carga contínua P64.30 exige candidata congelada e laboratório persistente separado.

### Checkpoints

CP00 e CP02 verificam a restauração e a base local. CP01 confirma a referência experimental P64.29 no remoto. CP03 cobre a identificação das referências ausentes. CP04 a CP09 têm evidência incremental pelos commits e testes focalizados. CP10, CP11 e CP13 devem ser conferidos nas execuções vinculadas ao SHA. CP12 e CP14 a CP16 seguem abertos até VPS, estabilidade e aceite físico. A restauração de código foi verificada em checkout independente.
