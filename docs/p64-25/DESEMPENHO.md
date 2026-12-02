# Desempenho

A P64.24 mediu p95 financeiro de 932 ms na base e 462 ms na candidata no ensaio misto. O pico separado foi de 721 ms. Esses valores servem de referência de protocolo para a P64.25.

A carga da P64.25 usa o CI em executor separado, banco fictício e fases de leitura de 30 s com 10, 30, 50 e 100 sessões. A etapa seguinte compara 50 chamadas financeiras e reconcilia o caixa. O limite exigido é 2.000 ms e a meta preferencial é 1.000 ms. [Resultados e artefatos](https://github.com/paulobhzt-tech/Apollo/actions/runs/46919295797)

| Sessões | Duração | Chamadas | p95 de leitura | Erros |
| --- | --- | --- | --- | --- |
| 10 | 30 s | 2.731 | 18 ms | 0 |
| 30 | 30 s | 6.723 | 65 ms | 0 |
| 50 | 30 s | 8.295 | 138 ms | 0 |
| 100 | 30 s | 10.398 | 257 ms | 0 |

O pico financeiro mediu **596 ms de p95** para 50 chamadas. Houve 25 vendas únicas, 25 reenvios idempotentes, estoque de 100 para 75 e R$ 0,00 de diferença no caixa desse cenário. A primeira execução foi marcada como falha pelo cenário posterior de estornos, que esperava R$ 84,00 na gaveta. O teste passou a conferir R$ 88,00 e as reversões por método. Com R$ 8,00 entregues e R$ 2,00 de troco em cada uma das duas vendas, a retirada líquida foi de R$ 12,00 em dinheiro e a reversão de R$ 8,00 em PIX. O código executável permaneceu igual.

A segunda execução concluiu todo o protocolo, incluindo dois caixas e atendimento concorrente. O pico financeiro repetido mediu **557 ms de p95**, 25 vendas únicas, 25 reenvios idempotentes e R$ 0,00 de diferença. A etapa de dois caixas executou 57 chamadas e mediu p95 geral de 222 ms. [Repetição e artefatos](https://github.com/paulobhzt-tech/Apollo/actions/runs/46920288427)
