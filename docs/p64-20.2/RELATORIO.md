# Apollo P64.20.2

**Prévia experimental. A homologação visual integral continua pendente.**

| Referência | Revisão |
| --- | --- |
| Base | `8021fc54520a2c4bcafbcef23ae21dd93a83727a` |
| Código, manifesto e capturas atuais | `e8d6d94bebc201d5ca218b59ae2d81be66549991` |
| Pacote usado como comparação anterior | `15859f3d0710df1871d20db20be6a6c01d9d079a` |
| Branch | `feat/p64-20-interface-consumer-finalizacao-operacional` |
| Branch principal | `b94730282029248b7e1e6153f30381621dfebb51` |

## Mudanças e verificação

- Vendas passou a exibir lista e detalhe selecionado. O cenário alternou um pedido aberto de R$ 40,00 e uma venda paga de R$ 10,00 e conferiu o detalhe correto.
- Estoque passou a combinar filtros de insumo e tipo. O cenário distinguiu ausência de perdas e baixa por venda para o mesmo insumo.
- A Central de Impressão ganhou prévia do ticket por setor. O teste abriu a prévia em iframe isolado e conferiu o item fictício. Nenhum ticket foi enviado à impressora.
- Produtos ganhou filtro por categoria com preservação da seleção. Contas ganhou filtro de vencimento combinado com situação e validação de intervalo invertido.
- O seletor de histórico no Financeiro se adapta à largura disponível a 175%. O teste conferiu 128 combinações de quatro resoluções e quatro níveis de zoom em oito módulos.
- Dinheiro, cédulas, troco, Pix manual, desconto, forma de recebimento personalizada, abertura de caixa e validação de cadastro receberam verificações específicas nos dois builds.
- O manifesto Web conferiu 37 arquivos. Os 72 testes locais de frontend e a bateria CI passaram. A comparação Playwright em laboratório passou na base e na candidata. A matriz de navegadores está disponível no CI.

A matriz agora tem 54 linhas com evidência específica nesta ou em revisões anteriores, incluindo 17 desta rodada. As 22 restantes ainda precisam de cenário específico. O aceite integral das 76 continua pendente. A galeria contém 84 capturas reais, com dois bancos fictícios independentes. As imagens originais ficam privadas.

[Galeria](PREVIAS.md) · [Matriz individual](MATRIZ-76-REFERENCIAS.md) · [Web/PWA da revisão](https://github.com/paulobhzt-tech/Apollo/actions/runs/46708132969/artifacts/15518519437) · [Bateria](https://github.com/paulobhzt-tech/Apollo/actions/runs/46708132969) · [Navegadores](https://github.com/paulobhzt-tech/Apollo/actions/runs/46708132967)

## Checkpoints

| Checkpoint | Estado | Evidência |
| --- | --- | --- |
| C0 | APROVADO COM EVIDÊNCIA | Bundle recuperado em clone independente. Build anterior preservado. Dump restaurado em outro banco fictício com um registro, saldo de 4.500 centavos e estoque 99 conferidos. |
| C1 e C2 | PENDENTE | Interface e galeria parciais. Faltam 22 cenários específicos e aceite visual. |
| C3 a C8 | PENDENTE | Precisão decimal, migração, conciliação financeira, impressão física e backup externo operacional permanecem em aberto. |
| C9 | PENDENTE | Ensaio P64.19 continua em andamento, com cerca de cinco horas na última verificação. A candidata final ainda precisa de ensaio próprio. |
| C10 | BLOQUEADO COM MOTIVO ESPECÍFICO | Equipamentos físicos e acesso experimental autorizado à VPS indisponíveis. |
| C11 | PENDENTE | Recuperação do C0 verificada. Rollback integrado da candidata ainda em aberto. |

O bundle e o dump permanecem no laboratório. No diretório privado, execute `sha256sum -c SHA256SUMS`, `git bundle verify c0.bundle` e `git clone c0.bundle recuperacao`. Confira o HEAD recuperado em `8021fc54520a2c4bcafbcef23ae21dd93a83727a`. O dump usa gzip e deve ser restaurado em namespace descartável, com remapeamento de `apollo_restore_test_p6419_c0.*` para `apollo_restore_test_p64202_c0.*`. [Hashes](evidencias/SHA256SUMS-C0.txt)

A principal permaneceu no SHA indicado. Produção e VPS ficaram intactas.
