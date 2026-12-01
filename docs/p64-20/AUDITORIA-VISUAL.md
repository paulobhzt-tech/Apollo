# Auditoria visual

O Chromium local executou 176 verificações de geometria, 88 por build. A matriz inclui as sete resoluções desktop solicitadas e 390 × 844. O tema escuro recebeu 10 níveis de 50% a 175% por resolução. O tema claro foi conferido a 100%. O teste aplica o nível pelo mesmo CSS do zoom da aplicação. Persistência após logout e reinício, toque físico e a matriz de formulários dos outros módulos seguem pendentes.

A P64.19 apresentou rolagem horizontal em 390 × 844 a 175%. A P64.20 passou nas 88 verificações de geometria desta rodada. Em cada uma, a confirmação estava dentro da janela, aceitando o teste de interação no centro do botão. No cenário misto, o caixa lançou dinheiro e crédito fictícios, alternou entre ajustes e pagamento e conferiu os lançamentos. O script também acionou o filtro de pedidos prontos e verificou o estado vazio. O pagamento ficou na tela de confirmação para a captura.

[Capturas reais](PREVIAS-INTERFACE.md) · [Verificações locais](evidencias/interface/pagamento-geometria.json) · [Matriz CI](https://github.com/paulobhzt-tech/Apollo/actions/runs/46656845113)

O teste Chromium de venda com resposta perdida falhou na primeira rodada porque procurava a opção fiscal antes de abrir Consumo e ajustes. O roteiro passou a usar a nova navegação e o mesmo teste passou localmente em 6,4 segundos em banco separado. A bateria CI completa da nova revisão tem acompanhamento no link acima.

O roteiro comparativo local passou em ambos os builds, com 15,7 s na P64.19 e 17,4 s na P64.20. Ele também registrou rotas administrativas, balcão e KDS. [Galeria estendida](PREVIAS-INTERFACE.md)
