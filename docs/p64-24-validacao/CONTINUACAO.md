# Continuação P64.24

O build web e os ensaios usam o commit `255a8b1731cc3ed38e7908ee43aa327c061131c1`, criado sobre `094dfb5474596894f52b9ee98f285eaa1766d8a5`. A verificação remota manteve a principal em `b94730282029248b7e1e6153f30381621dfebb51`. Todos os ensaios usam dados fictícios.

Foram validados 76 IDs e os respectivos hashes no CSV e nos manifestos recebidos. As oito prévias coincidem entre os dois anexos e foram inspecionadas. Os arquivos extraídos ficaram no diretório privado do laboratório. O hash valida o conteúdo recebido contra esses inventários.

- [Comparação visual dos 12 módulos](MATRIZ-12.md)
- [Matriz dos 76 estados funcionais](MATRIZ-76.md)
- [Log Chromium e matriz de geometria](evidencias/continuacao/chromium.log)
- [Manifesto do build web](evidencias/continuacao/build-integrity.json)
- [Bateria de backend, frontend e desktop](https://github.com/paulobhzt-tech/Apollo/actions/runs/46913625170)
- [Matriz Chromium, Firefox, WebKit e Android emulado](https://github.com/paulobhzt-tech/Apollo/actions/runs/46913624942)
- [Docker, restauração e exercício de rollback](https://github.com/paulobhzt-tech/Apollo/actions/runs/46913625230)
- [Instalador Windows experimental e smoke virtual](https://github.com/paulobhzt-tech/Apollo/actions/runs/46913624907)
- [Ensaio de backup SFTP isolado](https://github.com/paulobhzt-tech/Apollo/actions/runs/46914366249)

A bateria isolada local registrou 494 testes de backend e 3 subtestes aprovados, incluindo restauração descartável e pagamentos parciais concorrentes. O desktop registrou 23 aprovações e o Vitest registrou 72. O Chromium local passou em seis cenários, incluindo 182 pares de resolução e zoom nas ações críticas de mesa e pagamento.

Em um ensaio curto de aproximadamente 120 segundos e 50 sessões, a base registrou p95 financeiro de 932 ms e a candidata registrou 462 ms. As duas execuções usaram o mesmo laboratório e o mesmo roteiro. Houve 48 chamadas financeiras por execução, quatro ciclos reconciliados e nenhuma venda duplicada nos cenários controlados. As desconexões durante a reinicialização induzida foram contabilizadas à parte. A rodada histórica de 2.931 ms não foi reproduzida nesse protocolo.

O Git Bundle completo da base tem SHA-256 `bf794e0c8a764695591715c01bb17d3adf25f6f0a3e279cf10d56a27a0353a9d`. A recuperação foi testada por clone independente, verificação do grafo e aplicação do bundle incremental da candidata. Os bundles permanecem no laboratório.

A implantação na HostGator depende de autorização e capacidade verificadas. A homologação física em Epson 80 mm, Windows, Android e iPhone está pendente. As cópias fictícias e os ensaios locais não certificam a configuração de uma impressora física ou a ativação do backup de produção.

## Carga progressiva

| Sessões autenticadas | Duração da fase | Requisições | p95 de leitura | Erros |
| --- | --- | --- | --- | --- |
| 10 | 30 s | 2.521 | 38 ms | 0 |
| 30 | 30 s | 5.842 | 124 ms | 0 |
| 50 | 30 s | 7.277 | 195 ms | 0 |
| 100 | 30 s | 9.430 | 345 ms | 0 |

Após as fases de leitura, o pico de 50 chamadas financeiras confirmou 25 vendas únicas e 25 reenvios idempotentes. O estoque caiu de 100 para 75, o caixa fechou com R$ 125,00 esperados e a diferença foi de R$ 0,00. O p95 financeiro foi de 721 ms.

- [Resultados brutos e reconciliações](evidencias/continuacao/desempenho-e-caixa.json)

## PWA e backup externo

O Chromium passou no desligamento real do servidor HTTPS descartável. O navegador reabriu o PWA com o mesmo perfil, preservou o shell público após recarregar e manteve a API fora do cache. Os três perfis (administrador, caixa e garçom) reabriram rascunhos criptografados e sincronizaram após interrupção HTTPS. O ensaio misto verificou o reenvio da fila e a consulta de recibos após reinício da API. O CI confirmou o transporte SFTP criptografado e a restauração descartável. A periodicidade de 15 minutos está configurada no timer versionado.

- [Interrupção da PWA](evidencias/continuacao/pwa-offline.log)
- [Cofre e reenvio offline por perfil](evidencias/continuacao/pwa-cofre.log)
- [Timer de backup](../../deploy/vps/apollo-cloud-backup.timer)

## Ensaio de oito horas

O ensaio contínuo com 50 sessões começou às 12h31 de 2 de dezembro de 2026, no horário de Brasília. O primeiro ciclo registrou baixa FEFO, recibos idempotentes e duas diferenças de caixa de R$ 0,00. A primeira amostra de 60 s registrou 7.351 chamadas HTTP, 12 chamadas financeiras e p95 financeiro de 236 ms. A coleta continua no laboratório. O relatório conclusivo depende das 28.800 s efetivas.

Para iniciar o ensaio, o laboratório trocou o MongoDB em contêiner por uma instância nativa em loopback. O contêiner atingiu o limite de descritores ao criar um novo banco descartável depois da carga progressiva, e a recriação esgotou o disco do executor. A instância nativa iniciou com limite de 16.384 descritores e banco fictício próprio.
