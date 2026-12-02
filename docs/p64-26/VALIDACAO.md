# Validação, pacotes e recuperação

O extrato Chromium registrou 25 cenários aprovados, 503 testes de backend e três subtestes. O build passou em Chromium, Firefox, WebKit e Android emulado. A bateria separada de cofre offline e interrupção real HTTPS passou em quatro cenários. A matriz de geometria aprovou 2.184 verificações de largura global e os fluxos críticos já cobertos. A verificação de foco e toque em todas as combinações segue pendente. [Matriz](https://github.com/paulobhzt-tech/Apollo/actions/runs/46924273509) · [Resumo](evidencias/resumo-ci.json) · [Backend, frontend e desktop](https://github.com/paulobhzt-tech/Apollo/actions/runs/46924273492) · [Segurança e build](https://github.com/paulobhzt-tech/Apollo/actions/runs/46924273494)

- Docker, Web/PWA e rollback com banco fictício foram concluídos. [Pacote](https://github.com/paulobhzt-tech/Apollo/actions/runs/46924273506)
- Instalador experimental e smoke em Windows virtual foram concluídos. [Instalador](https://github.com/paulobhzt-tech/Apollo/actions/runs/46924273486)
- Print Agent foi gerado e verificado em CI. A impressão física continua pendente. [Print Agent](https://github.com/paulobhzt-tech/Apollo/actions/runs/46951467189)
- Backup SFTP e restauração passaram no laboratório descartável. A entrega periódica no destino operacional segue pendente. [Backup e restauração](https://github.com/paulobhzt-tech/Apollo/actions/runs/46951461600)

A tag local `p64-26-checkpoint-base` aponta para a base obrigatória. O Git Bundle completo foi restaurado em clone independente e passou em `git fsck --full`. SHA-256 `b03ac7c7a49a8ecca75970bf0ab35d8735796ff7c48e44e7a362663f5aea54b7`. Para recuperar o código, faça checkout da tag em clone do bundle. Para rollback de aplicação com divisões ativas, preserve o banco e os recibos, concilie as divisões antes da troca e confirme compatibilidade em cópia descartável. O teste Docker de rollback não demonstra que a versão antiga consegue operar divisões P64.26 ainda em aberto.

O ensaio de oito horas da P64.24 continuava ativo no checkpoint anexado. A carga P64.26 passou em executor independente com o mesmo código executável do build testado. Esse protocolo de curta duração não comprova o ensaio P64.26 de oito horas. [Carga progressiva](https://github.com/paulobhzt-tech/Apollo/actions/runs/46951620531)

O bundle incremental até `14a2ae8d4290baa511ee2d75cedcdfcaad8a5782` foi aplicado ao clone independente restaurado. SHA-256 `3d85dc27b91e747bb25cd56d4efa19580f3d86242aabb2925d01637177c974d5`.

## Carga progressiva e conciliação

| Sessões | Chamadas | p95 de leitura | Erros |
| --- | --- | --- | --- |
| 10 | 2723 | 20 ms | 0 |
| 30 | 6344 | 93 ms | 0 |
| 50 | 7788 | 171 ms | 0 |
| 100 | 9462 | 321 ms | 0 |

O pico financeiro do protocolo comparável registrou p95 de 651 ms, 25 vendas únicas, 25 reenvios idempotentes e R$ 0,00 de diferença. A rotina de dois caixas e um garçom também passou com R$ 0,00 nos fechamentos e estornos. A carga progressiva usa o roteiro anterior. A concorrência das cotas foi verificada separadamente no cenário de ponta a ponta. [Métricas da rodada](evidencias/carga-progressiva.json) · [Execução](https://github.com/paulobhzt-tech/Apollo/actions/runs/46951620531)
