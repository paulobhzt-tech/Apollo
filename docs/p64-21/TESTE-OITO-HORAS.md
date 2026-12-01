# Ensaio consecutivo de oito horas

O executor da P64.21 usa o cenário misto existente, 50 sessões autenticadas, 28.800 segundos em relógio monotônico, checkpoints JSONL persistentes e métricas. Enquanto o supervisor está ativo, o cenário pode reiniciar a aplicação e continuar a contagem. Interromper o supervisor encerra a tentativa consecutiva. Uma execução posterior começa em um novo diretório e banco, preservando os resultados anteriores.

Pré-requisitos do laboratório: checkout limpo, build Web com manifesto, diretório dedicado com `venv/bin/python`, Docker local e a réplica fictícia `p6421` no contêiner `apollo-p6421-mongo`, porta 18658 publicada só em loopback. A aplicação usa a porta 18657.

```bash
bash tools/p6417-lab/run-p6421.sh /caminho/do/laboratorio "$(git rev-parse HEAD)" preflight
bash tools/p6417-lab/run-p6421.sh /caminho/do/laboratorio "$(git rev-parse HEAD)" endurance
```

Confira `supervisor.log`, `mixed-checkpoints.jsonl`, `mixed-result.json`, `mixed.exit` e `resources.log` no diretório da tentativa. A execução integral precisa de 28.800 segundos comprovados, ausência de falhas críticas e conciliação de caixa, estoque e operações. O cenário misto existente ainda não cobre toda a lista solicitada, inclusive produção interna e backup externo periódico.
