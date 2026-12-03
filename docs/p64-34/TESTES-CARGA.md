# Testes de carga

A candidata foi submetida a 10, 30, 50 e 100 sessões autenticadas em banco fictício separado no workflow Chromium. O teste mede latências e desconexões e verifica 50 requisições financeiras concorrentes, 25 ordens únicas e conciliação de caixa e estoque. [Execução e evidências](https://github.com/paulobhzt-tech/Apollo/actions/runs/47151237659)

## Execução local na réplica P64.34

| Sessões | Requisições | p50 | p95 | p99 | Erros | Desconexões |
| --- | --- | --- | --- | --- | --- | --- |
| 10 | 2682 | 10 ms | 25 ms | 41 ms | 0 | 0 |
| 30 | 5461 | 63 ms | 127 ms | 173 ms | 0 | 0 |
| 50 | 6850 | 126 ms | 193 ms | 231 ms | 0 | 0 |
| 100 | 7450 | 298 ms | 421 ms | 496 ms | 0 | 0 |

Foram 30 segundos por nível. As 50 requisições concorrentes geraram 25 vendas únicas, 25 reenvios e uma baixa por venda. O estoque passou de 100 a 75 e a diferença de caixa foi R$ 0,00. [Conciliação](evidencias/p43-financial-load.json) · [Amostras de CPU, memória e disco](evidencias/load-resources.txt)
