# Apollo PDV P64.20.3

**Prévia experimental com 70 de 76 referências acompanhadas de evidência específica. O aceite visual integral continua pendente.**

| Referência | Revisão |
| --- | --- |
| Base | `97bfca996e7cc579cc6f60e8c8ac7fe3f2c8ae9b` |
| Código compilado e capturas da candidata desta rodada | `9493ecc5e7d1d53755fde9ebb6d62d4e981b1906` |
| Build anterior usado nas comparações locais | `e8d6d94bebc201d5ca218b59ae2d81be66549991` |
| Branch | `feat/p64-20-interface-consumer-finalizacao-operacional` |
| Principal observada | `b94730282029248b7e1e6153f30381621dfebb51` |

## Resultado

- Diagnóstico passou a exibir origem, porta, identificação, versão do cliente e autorização do terminal. A consulta no navegador foi verificada. Verificação em máquina Windows permanece pendente.
- Produtividade ganhou ordenação e layout adaptável. O laboratório comparou dois garçons com volumes e vendas diferentes. A tabela de rentabilidade do Financeiro reaproveita o layout semântico que vira cartões em larguras reduzidas.
- O histórico foi conferido com venda paga, estornada e pedido aberto juntos. A fila foi exercitada com reserva e aceite de spooler simulado, seguidos de confirmação pela interface. Esse caso verifica o fluxo de software.
- A rodada verificou preferências nos temas claro e escuro, persistência de dados, criação e vínculo de categoria, edição de produtos em 800 × 600, seleção persistente, produto desativado e reativado, estado vazio, rascunho e renomeação da mesa.
- A comparação local passou nos dois builds. Os 72 testes de frontend, manifesto com 37 arquivos, bateria e validação de segurança passaram. A revisão anterior passou nos quatro navegadores. A matriz de navegadores da candidata está na execução vinculada.

São 16 referências que receberam evidência pela primeira vez nesta rodada e dois cenários complementados. Seis ainda carecem de evidência específica, referentes a permissões, indicadores por categoria, comanda longa, limites financeiros, serviços integrados e histórico de pedidos com transferência. Os recortes dos testes estão descritos na matriz. As originais seguem privadas.

[Galeria](PREVIAS.md) · [Matriz individual](MATRIZ-76-REFERENCIAS.md) · [Web/PWA](https://github.com/paulobhzt-tech/Apollo/actions/runs/46711662143/artifacts/15522226704) · [Bateria](https://github.com/paulobhzt-tech/Apollo/actions/runs/46711662143) · [Navegadores](https://github.com/paulobhzt-tech/Apollo/actions/runs/46711661994)

## Checkpoints e recuperação

- **C0 aprovado com evidência.** Bundle Git recuperado em clone separado no SHA da base. Pacote Web anterior preservado. Dump fictício restaurado no namespace dedicado com um registro, R$ 45,00 e estoque 99 conferidos. Os dados de recuperação ficam privados. [SHA-256](evidencias/SHA256SUMS-C0.txt)
- **C1 e C2 pendentes.** Matriz, capturas e build publicados para avaliação. Aceite visual integral e seis cenários específicos em aberto.
- **C3 a C8 pendentes.** Precisão decimal, conversões, divergência histórica de caixa, backup externo operacional e etapas físicas aguardam a sequência solicitada.
- **C9 pendente.** Ensaio anterior P64.19 seguia ativo com 50 sessões e mais de cinco horas e quinze minutos decorridos. A amostra identifica o SHA original e não é resultado final. [Amostra sem identificadores de pedidos](evidencias/p6419-ultima-amostra.json)
- **C10 bloqueado.** Homologação depende de acesso ao hardware físico e à VPS experimental autorizada.
- **C11 pendente.** Recuperação do C0 verificada. Rollback integral da candidata em aberto.

No diretório privado do C0, use `sha256sum -c SHA256SUMS`, `git bundle verify c0.bundle` e `git clone c0.bundle recuperacao`. Confira o SHA inicial. O dump pode ser restaurado com `mongorestore --archive=banco-ficticio.gz --gzip --nsFrom 'apollo_restore_test_p6419_c0.*' --nsTo 'apollo_restore_test_p64203_c0.*'` em réplica descartável. Produção e VPS ficaram intactas.
