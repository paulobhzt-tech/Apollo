# Matriz operacional P64.38.3

| Frente | Evidência e alcance | Aceite operacional |
|---|---|---|
| Mesas, comandas, balcão, garçons e caixa | Bateria CI da branch passou. Registrar cenário integrado com dois caixas e três garçons, sessões interrompidas e reenvios. | Pendente |
| Pagamentos, recebimentos, PIX, estornos e fechamento | R$ 0,00 no smoke fictício histórico de restauração. Reconciliar pedidos, recibos, caixa e relatórios no ensaio comercial simulado. | Pendente |
| Estoque, insumos, fichas, rendimento, custos, lotes, validade, FEFO, inventário e compras | Bateria CI passou. Reconciliar baixa única, custo, lote e saldo após concorrência, repetição e estorno. | Pendente |
| Financeiro, DRE, relatórios e contas a pagar e receber | Reconciliar lançamentos, recebimentos e relatórios do cenário integrado. | Pendente |
| Cadastros, colaboradores, permissões, auditoria e Access | Verificar segregação de funções, PIN, MFA, revogação e trilha completa na candidata isolada. | Pendente |
| KDS cozinha e bar e Central de Impressão | Saída física anterior confirmada pelo proprietário. A validar a integração por setor, falhas parciais e idempotência da candidata. | Complementar |
| Lite, Smart Sync, Windows, Android e iPhone | Escopo em [homologação física](HOMOLOGACAO-FISICA.md). | Pendente |
| Domínio, VPS, backup e oito horas | 503 no domínio, acesso SSH indisponível e 0/32 restaurações externas. | Bloqueado |

[CI da bateria](https://github.com/paulobhzt-tech/Apollo/actions/runs/48420843831) · [Histórico da matriz](MATRIZ-HOMOLOGACAO.md)

O smoke oficial da candidata executou um ciclo de 30,322 s. O cenário de restaurante simulou dois caixas e três garçons, com três pedidos pagos de R$ 45,00 no total, três recibos offline, seis tickets KDS e seis aceites do spooler simulado. Registrou reinício do backend, três baixas por insumo e diferença de R$ 0,00 em ambos os caixas. Outro cenário registrou dez vendas únicas, dez reenvios, baixa de onze unidades, estornos com diferença zero e restauração fictícia com os mesmos IDs e valores e repetição sem duplicidade. Esses cenários são reutilizáveis. A cobertura contínua e os dispositivos físicos seguem pendentes. [Relatórios e manifesto do smoke](https://github.com/paulobhzt-tech/Apollo/actions/runs/48383842767/artifacts/16323802772)
