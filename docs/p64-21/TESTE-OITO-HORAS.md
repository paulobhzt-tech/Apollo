# Ensaio consecutivo de oito horas

O executor da P64.21 usa o cenário misto existente, 50 sessões autenticadas, 28.800 segundos em relógio monotônico, checkpoints JSONL persistentes e métricas. Enquanto o supervisor está ativo, o cenário pode reiniciar a aplicação e continuar a contagem. Interromper o supervisor encerra a tentativa consecutiva. Uma execução posterior começa em um novo diretório e banco, preservando os resultados anteriores.

Prepare um checkout limpo, o build Web com manifesto e um diretório de laboratório com `venv/bin/python`, o Docker local e a réplica fictícia `p6421` no contêiner `apollo-p6421-mongo`, porta 18658 publicada só em loopback. A aplicação usa a porta 18657.

```bash
bash tools/p6417-lab/run-p6421.sh /caminho/do/laboratorio "$(git rev-parse HEAD)" preflight
bash tools/p6417-lab/run-p6421.sh /caminho/do/laboratorio "$(git rev-parse HEAD)" endurance
```

Confira `supervisor.log`, `mixed-checkpoints.jsonl`, `mixed-result.json`, `mixed.exit` e `resources.log` no diretório da tentativa. A execução integral precisa de 28.800 segundos comprovados, ausência de falhas críticas e conciliação de caixa, estoque e operações. O cenário misto existente ainda não cobre toda a lista solicitada, inclusive produção interna e backup externo periódico.

## Execução curta comprovada

A pré-verificação do SHA `4fcb9ad8fc79f753ab0948abf1a97fb3ff235314` completou 120,35 segundos com 50 sessões e quatro ciclos. Registrou 15.385 chamadas HTTP, 48 operações financeiras, 200 desconexões planejadas, p95 geral de 118 ms e p95 financeiro de 385 ms. Os dois caixas fecharam com R$ 0,00 de diferença em cada ciclo e o estoque fictício foi de 100 para 96. O ensaio de oito horas continua pendente.

Uma tentativa anterior encontrou o limite inicial de descritores do contêiner MongoDB. O limite foi elevado de 1.024 para 16.384 no contêiner descartável, com recuperação do mesmo volume, e a pré-verificação foi executada novamente. Para um contêiner novo, configure o limite na criação, com `--ulimit nofile=16384:16384` ou superior.

[Checkpoint e resultado](evidencias/preflight-50-sessoes.json)

## Início do ensaio prolongado

A tentativa iniciou em 1º de dezembro de 2026 às 16h57, no horário de Brasília, com 50 sessões. A primeira amostra comprovou 60,003 segundos, 7.845 chamadas HTTP, p95 geral de 93 ms e p95 financeiro de 380 ms. O primeiro ciclo fechou os dois caixas com diferença de R$ 0,00 e conferiu estoque 99. O prazo de oito horas permanece pendente até existir um resultado integral.

[Registro inicial](evidencias/ensaio-prolongado-inicio.json)
