# Apollo P64.20.1

**Prévia experimental parcial. C1 e C2 permanecem pendentes.**

- Base `bf74f921ea2012d8078b2dc0babb07eabd0d22d5`.
- Código compilado `15859f3d0710df1871d20db20be6a6c01d9d079a`. A rodada principal de capturas e geometria usou `91e238ecf5ecaa8fe2a1c5a2e054bd20c6e6d877`.
- Branch `feat/p64-20-interface-consumer-finalizacao-operacional`.
- Cinco commits de código, testes e automação desde a base, além dos registros documentais.
- Principal confirmada em `b94730282029248b7e1e6153f30381621dfebb51`. Produção e VPS ficaram intactas.

## Implementação e resultados

| Área | Entrega | Limite do teste |
| --- | --- | --- |
| Navegação e acesso | Faixa agrupada, rodapé de rota removido, atalhos recolhíveis, foco inicial e busca de operador com Escape. | Três cenários de sessão, layout e garçom passaram com respostas de API fictícias controladas. |
| Mesas e balcão | Atendimento amplo de início com opção de centralizar, menu contido, catálogo e carrinho adaptáveis, triagem de prontos no garçom. | A comparação local abriu a mesa, alternou a janela, verificou F3 e adicionou item no balcão. |
| Pagamento, pré-conta e revisão | Mantidos pagamento e divisão anteriores. Pré-conta passou a separar prévia e ajustes, a revisão preserva os comandos fora da lista rolável. | Comparação local exercitou dinheiro e crédito fictícios, divisão por item, pré-conta, cálculo por pessoas e a ação de compartilhar sem envio externo. |
| Caixa, produtos e ficha | Atalhos focáveis de movimentação e fechamento, editor de produto com ação de gravação fora da rolagem das abas. | O teste conferiu foco na seção de fechamento, abriu a ficha e verificou insumo e ação Salvar. |
| Administrativo | Histórico com situação e cartões em largura reduzida, atalhos nos indicadores, busca de colaboradores, seleção de aba de configuração na URL. | O roteiro exerceu consulta sem vendas estornadas, busca de colaborador e recarregamento da aba Sync. |
| Impressão, KDS e Sync | Filtros para revisão de impressão, etapa de produção e pendências de terminais. | Consultas e estados vazios verificados. Impressão física e testes operacionais de terminais continuam pendentes. |

O build Web/PWA verificou 37 arquivos. A bateria do GitHub Actions e a validação de segurança passaram nessa revisão. A comparação local Chromium passou nos dois builds, com 28,5 s na base e 34,8 s na candidata. O cenário de zoom e o de atalhos da mesa passaram em 3,1 minutos. O recebimento manteve total e confirmação visíveis nas 234 combinações das nove resoluções desktop testadas e 26 níveis de zoom de 50% a 175%. A automação comparativa agora prepara seu certificado em diretório próprio. Chromium, WebKit e Firefox passaram no CI da revisão de capturas. O CI Android revelou notificação sobrepondo Revisar envio. A revisão atual mantém a notificação visível e libera o toque nos comandos da mesa. O reteste local Android passou, com 50 unidades e o comando de envio visível. [Execução que revelou a falha](https://github.com/paulobhzt-tech/Apollo/actions/runs/46660807232)

As 76 linhas foram atualizadas com observações individuais e ligações para o código. 37 linhas apontam para capturas da candidata e testes com escopo descrito. Nas outras 39, consta o cenário específico que ainda falta verificar. Nenhuma linha recebeu aceite integral. A galeria contém 61 capturas da aplicação, com origem e etapa indicadas.

O ensaio de oito horas da P64.19 passou de uma hora na última amostra desta rodada. Precisão decimal, a divergência de R$ 84,00 e R$ 88,00, homologação física, backup externo operacional, novo ensaio de oito horas e rollback integrado continuam pendentes.

[Galeria](PREVIAS-INTERFACE.md) · [Matriz visual](MATRIZ-76-REFERENCIAS.md) · [Checkpoints](CHECKPOINTS.md)

[Pacote Web/PWA](https://github.com/paulobhzt-tech/Apollo/actions/runs/46662281499/artifacts/15494548035) · [Bateria](https://github.com/paulobhzt-tech/Apollo/actions/runs/46662281499) · [Segurança](https://github.com/paulobhzt-tech/Apollo/actions/runs/46662281103) · [Navegadores](https://github.com/paulobhzt-tech/Apollo/actions/runs/46662281094)
