# P64.38.3 — Aceite da importação do catálogo

**12 de dezembro de 2026 · Ambiente Final · Importação concluída e aprovada**

O responsável confirmou presencialmente o encerramento normal da execução do importador `48fc7e4ea9231d7199e195e860fe889d5239d922` com a candidata `96b41ee`. Este registro consolida o aceite comunicado pelo responsável. O checkpoint e os comprovantes operacionais permanecem sob custódia privada. Preservar o catálogo. Não repetir a recuperação ou a importação.

| Indicador | Resultado presencial |
|---|---:|
| Produtos | 207 |
| Ativos | 201 |
| Inativos | 6 |
| Fotografias | 117 |
| Categorias | 11 |
| Impressão na cozinha | 37 |
| Impressão no bar | 16 |
| Sem impressão de produção | 154 |
| Ambientes preservados | 4 |
| Duplicidades | 0 |

O responsável confirmou persistência, idempotência, backups anterior e posterior, restaurações isoladas e novo backup externo verificado pelo monitor. Os dois destinos de impressão coexistem com os outros dois ambientes preservados. Conforme aceite, os itens sem impressão podem aparecer no KDS da cozinha. Os combos seguem adiados.

## Conferência comercial e operacional

A planilha privada de referência contém 207 identificadores e 207 nomes normalizados distintos, 11 categorias e preços positivos. As contagens de disponibilidade, fotografias indicadas e roteamento coincidem com o aceite. A revisão encontrou valores de custo e unidades de venda que exigem confirmação comercial. Restam o confronto dos preços exibidos e a conferência visual das fotos no Final. Nenhum cadastro foi modificado nesta revisão.

A homologação física anterior da [impressora](HOMOLOGACAO-FISICA.md) comprovou duas vias, cortes independentes, legibilidade e recuperação após religamento. A última coleta anterior à importação não identificou impressoras ou agentes cadastrados no Final. O desenho aprovado utiliza uma fila física de 80 mm com dois cadastros lógicos e perfis separados por setor. Em réplica descartável, dois terminais com a mesma fila receberam os itens dos respectivos setores. O item sem impressão foi excluído e o reenvio da confirmação não repetiu a tarefa. Esse ensaio não acionou equipamento físico.

Em réplica descartável autenticada, passaram 163 testes de operação e 19 de pagamentos parciais e reconciliação. A primeira rodada combinada teve cinco falhas por ausência de identificação do operador e seis casos ignorados por exigirem banco próprio. A suíte de pagamentos foi repetida no banco descartável e modo compartilhado previstos em `quality-checks.yml`. Os cenários que selecionam caixa individual também passaram. O aceite de campo ainda depende de reconciliação no modo efetivo da loja.

## Condições para a liberação

| Frente | Evidência ainda necessária |
|---|---|
| Windows e impressão | Confirmar binários instalados, vínculo dos dois terminais ao Final, autoinício e saída física de cada setor sem duplicação. Preservar os perfis anteriores. |
| Android, iPhone e KDS | Conferir a versão instalada, sessão, operação móvel e transições por setor em dispositivos físicos. Validar o item sem impressão em pedido misto. |
| Smart Sync | Interromper a conexão em ensaio isolado, reenviar com o mesmo identificador e verificar um único efeito no pedido, pagamento, estoque e tickets. |
| Pagamentos, estoque e fechamento | Confirmar fichas e unidades, verificar venda, pagamento parcial, estorno e saldo de dois caixas. Exigir diferença financeira nula e movimento de estoque reconciliado. |
| Continuidade | Consolidar evidências de duração, janelas de recuperação, restauração e reversão previstas no plano vigente. O backup deste lote comprova a janela da importação. |

**Implantação pendente de autorização explícita.** Manter candidata, produção, dados, backups, DNS, Apache, autenticação e branch principal preservados. Antes da mudança, conferir os aceites, o [plano de implantação](PLANO-IMPLANTACAO.md) e o [plano de reversão](PLANO-ROLLBACK.md). A aprovação do catálogo não autoriza a mudança do domínio.
