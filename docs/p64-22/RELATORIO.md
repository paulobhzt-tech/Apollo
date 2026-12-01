# Apollo PDV P64.22

**Candidata experimental. Liberação operacional bloqueada.**

| Registro | Resultado |
| --- | --- |
| Base | `6e6f535ee2d4ac1f4d4f2c8bdf63c876a2fb0e85`, HEAD remoto da P64.21 no início. |
| Candidata empacotada | `6315ff73fed682a19bb7dfd0026fcd953ffb5700`. Evidências e roteiro de teste publicados em commit posterior, sem mudanças no aplicativo. |
| Branch | `feat/p64-22-desbloqueio-operacional-definitivo`. |
| Principal | `b94730282029248b7e1e6153f30381621dfebb51` no início. Nenhum merge ou interação com produção. |
| Software | Conversão de unidades e embalagens em compras, origem da quantidade e do custo preservada no registro. Arredondamento da taxa de serviço ao centavo mais próximo, com meio centavo arredondado para cima. |
| Backend | 491 testes e 3 subtestes aprovados em banco fictício. Cenário real de compras concorrentes com gramas e caixa, replay e rollback. |
| Web | 72 testes locais aprovados, manifesto com 37 arquivos e teste da compra no Chromium local. Teste de vínculo de cliente, transferência e estoque aprovado. Formulário da compra conferido a 50%, 90% e 175% em 390×844 e 800×600, com ação alcançável e sem rolagem horizontal global. |
| Navegadores | Chromium, Firefox, WebKit e Android emulado aprovaram a matriz de CI. A primeira execução do WebKit foi cancelada durante a instalação e passou na segunda tentativa. |
| Pagamento | O cenário de R$ 150,00 por itens vinculados produziu 3 baixas de R$ 50,00, com saldos de R$ 100,00, R$ 50,00 e R$ 0,00 e 3 reenvios sem duplicação. O caixa fechou com diferença de R$ 0,00. A comanda permaneceu aberta. |
| Referências | 76 arquivos originais recuperados, CRC e ordem conferidos. A comparação inicial usa capturas históricas do Apollo. As 76 ainda aguardam aceite do proprietário. |
| Oito horas | Tentativa anterior consultada e mantida ativa. Resultados pertencem à P64.21 e continuam incompletos. [Amostra](evidencias/amostra-p6421.json) |
| Windows | Build de teste, smoke em Windows Server 2025 e 2022, Authenticode `NotSigned`. Windows 11 físico pendente. |
| Rollback | Git Bundle restaurado e verificado com `git fsck --full`. Docker verificou troca, rollback e restauração de banco fictício em CI. |

## Evidências e artefatos

- [Matriz original](MATRIZ-76-REFERENCIAS.md), [matriz funcional](MATRIZ-FUNCIONAL.md), [prévias](PREVIAS.md) e [checksums](evidencias/SHA256SUMS).
- [Bateria](https://github.com/paulobhzt-tech/Apollo/actions/runs/46735559123), [compilação](https://github.com/paulobhzt-tech/Apollo/actions/runs/46735558854) e [matriz de navegadores](https://github.com/paulobhzt-tech/Apollo/actions/runs/46735558803).
- [Docker, Web/PWA, bundles e rollback](https://github.com/paulobhzt-tech/Apollo/actions/runs/46735558878/artifacts/15536281107).
- [Instalador Windows](https://github.com/paulobhzt-tech/Apollo/actions/runs/46735558936/artifacts/15535372161) e [agente de impressão](https://github.com/paulobhzt-tech/Apollo/actions/runs/46735559041/artifacts/15533909187).
- [Transferência SFTP e restauração fictícia aprovadas em CI](https://github.com/paulobhzt-tech/Apollo/actions/runs/46735558835). O destino externo autorizado, a ativação do timer e a restauração fora do laboratório continuam pendentes.
- [Ambiente experimental](AMBIENTE-EXPERIMENTAL.md) e [roteiro físico](HOMOLOGACAO-FISICA.md).

O [roteiro reproduzível de recebimentos por item](scripts/testar-recebimentos-por-item.py) executa em réplica local descartável com um banco novo e caixa compartilhado.

## Checkpoints

| CP | Estado | Verificação, limite e recuperação |
| --- | --- | --- |
| 00 | Aprovado | Base `6e6f535`. Bundle de segurança local SHA-256 `46a871d926eb1a5cb0ec266f970fb449867e72af0bb0889132abe903605ed624`. Restauração independente e conferência do HEAD. Bundle de CI com tag `p64-22-checkpoint-00`. |
| 01 | Parcial | 76 originais conferidos. Matriz inicial publicada e referências privadas preservadas. Faltam execução e aprovação individual de todos os fluxos. |
| 02 | Parcial | Arredondamento corrigido e exemplo por itens comprovado em `6315ff7`. Baixa autônoma por pessoa, percentual e valor livre pendente. |
| 03 | Parcial | Compra convertida e comparativo executado em `6315ff7`. Rendimento e outros fluxos de estoque exigem validação adicional. |
| 04 | Parcial | Bateria existente executada. Integração com baixa autônoma e cobertura integral pendentes. |
| 05 | Bloqueado | Transferência e restauração SFTP aprovadas no CI. Falta destino de teste autorizado. |
| 06 | Parcial | Pacotes de Windows e impressão gerados em `6315ff7`. Epson e dispositivos físicos pendentes. |
| 07 | Parcial | Bateria local, integração e CI vinculados a `6315ff7`. Aceite operacional integral pendente. |
| 08 | Pendente | Acompanhamento da execução P64.21. Oito horas da P64.22 exigem cenário ampliado. |
| 09 | Bloqueado | Acesso experimental à HostGator indisponível. |
| 10 | Bloqueado | Roteiro preparado. Execução presencial e aceite do proprietário pendentes. |
| 11 | Parcial | Pacotes experimentais publicados. Evidência e roteiro disponíveis. Liberação bloqueada. |

Os ensaios usaram apenas bancos fictícios. Os Git Bundles preservam o histórico do repositório, incluindo arquivos preexistentes versionados. Use os arquivos de banco fictício do ensaio Docker para restaurar o laboratório.

Para recuperar a base, confira o checksum do pacote, execute `git bundle verify Apollo-P6422-C0.bundle` e `git clone --no-checkout Apollo-P6422-C0.bundle recuperacao`. Nesse clone, confira a tag `p64-22-checkpoint-00` em `6e6f535ee2d4ac1f4d4f2c8bdf63c876a2fb0e85`. O bundle da candidata contém o HEAD empacotado e histórico completo.
