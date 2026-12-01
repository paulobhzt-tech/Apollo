# Relatório P64.21

**BLOQUEADA — COM MOTIVOS ESPECÍFICOS.**

| Registro | Resultado |
| --- | --- |
| SHA informado | `97bfca996e7cc579cc6f60e8c8ac7fe3f2c8ae9b` |
| SHA inicial adotado | `23638793c5eb33928b2f4671c4d486748c2bac13` |
| Branch experimental | `feat/p64-21-consolidacao-definitiva-operacional` |
| Revisões de código | `7cf4b82`, `6878ba3`, `7a75d71` |
| SHA da primeira revisão empacotada | `6878ba35e7012aabd637302a577e3c755d4332ac` |
| SHA da candidata empacotada | `4fcb9ad8fc79f753ab0948abf1a97fb3ff235314` |
| SHA do manifesto e da captura local | `7a75d711432398163b791ea3b9e5b882d3296de3` |
| Referências | 0 aprovadas, 70 parciais, 6 bloqueadas. Aceite visual pendente nas 76. |
| Implementação | Validação em centavos no fluxo compartilhado de balcão, mesa e pagamento parcial por itens. Workflows experimentais e executor com tentativas isoladas. |
| Falhas corrigidas | API aceitava frações de centavo. Primeiro ensaio usou nome de banco acima do limite do MongoDB. |
| Backend e frontend | 477 testes de backend, 3 subtestes e 72 testes de frontend aprovados. |
| Caixa | R$ 0,00 de diferença na venda mista fictícia validada em Chromium. |
| Estoque | Estoque final 99, uma venda paga de R$ 10,00 e reenvio idempotente. |
| Smart Sync | Cobertura automatizada parcial, com cenário de reenvio e bateria de backend. |
| Impressão | Agente e paginação em memória verificados em CI. Epson física pendente. |
| Backup externo | Bloqueado por ausência de destino experimental configurado. |
| Restauração | Bundle restaurado em outro clone, dump fictício restaurado em outro namespace. |
| Windows | Instalador de laboratório verificado em Windows Server 2025 e 2022. Ausência de assinatura digital. Windows 11 físico pendente. |
| Android e iPhone | Emulação Playwright. Instalação física pendente. |
| VPS | Acesso experimental autorizado indisponível. |
| Carga curta | Leituras com 10, 30 e 50 sessões aprovadas. O p95 financeiro de 2,847 s reprovou a rodada com outros testes ativos. Na repetição isolada, base e candidata passaram com 0,926 s e 0,947 s. |
| Operação de oito horas | Pré-verificação de 120,35 s com 50 sessões aprovada. Ensaio prolongado iniciado, com primeira amostra de 60,003 s. A duração integral ainda carece de comprovação. [Ensaio](TESTE-OITO-HORAS.md). |
| Homologação física | Pendente. [Roteiro](HOMOLOGACAO-FISICA.md). |
| Rollback | Ensaio Docker concluído em CI e Git verificado em clone separado. |
| Produção e branch principal | Execução restrita a loopback, CI e branch experimental. Branch principal observada em `b94730282029248b7e1e6153f30381621dfebb51` antes e após a publicação. |

[Commits publicados](https://github.com/paulobhzt-tech/Apollo/commits/feat/p64-21-consolidacao-definitiva-operacional/) · [Testes](TESTES-COMPLETOS.md) · [Prévias](PREVIAS.md) · [Pendências](PENDENCIAS-REAIS.md)

## Artefatos gerados em CI

- Docker, Web/PWA, imagens de rollback, manifestos, bundles e evidências da restauração. [Artefato](https://github.com/paulobhzt-tech/Apollo/actions/runs/46730792112/artifacts/15531963174)
- Instalador Windows de laboratório, SHA-256 e resultado de Authenticode. [Artefato](https://github.com/paulobhzt-tech/Apollo/actions/runs/46730792110/artifacts/15534515083)
- Agente de impressão e evidências de paginação. [Artefato](https://github.com/paulobhzt-tech/Apollo/actions/runs/46730792343/artifacts/15531024685)
