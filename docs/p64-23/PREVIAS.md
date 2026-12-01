# Comparativo real da interface

Capturas de Chromium, dados fictícios e viewport 1366×768. O build anterior é a P64.22 em `6315ff73fed682a19bb7dfd0026fcd953ffb5700`. A candidata corresponde a `f21de69a82aab4f16e5c3a575c4983dc134f7945`.

| Região | Antes | Depois |
| --- | --- | --- |
| Cabeçalho e painel a 90% | [Base](evidencias/antes/painel-90.png) | [Candidata](evidencias/depois/painel-90.png) |
| Cabeçalho e painel a 175% | [Base](evidencias/antes/painel-175.png) | [Candidata](evidencias/depois/painel-175.png) |
| Acesso por PIN | [Base](evidencias/antes/pin.png) | [Candidata](evidencias/depois/pin.png) |
| Cadastro de funcionário a 175% | [Base](evidencias/antes/cadastro.png) | [Candidata](evidencias/depois/cadastro.png) |

A 175%, a faixa do aplicativo sob o aviso fictício caiu de cerca de 393 px para 210 px. Os rótulos quebrados da base aparecem em linha na candidata. Os atalhos que não cabem permanecem acessíveis em Mais atalhos. O teste percorreu os 26 níveis de zoom oferecidos, conferiu a altura, a largura, os rótulos, a abertura do menu e a ação do cadastro. [Teste](../../tests/e2e/p6423-ribbon.spec.ts) · [Manifesto](evidencias/manifesto-web.json)

O cenário de R$ 150,00 foi repetido via API HTTPS real e conferido no histórico do Chromium. A página exibiu uma comanda “Quitado em partes”, três recibos “Pago” e a ação Cupom. O estoque fictício baixou de 100 para 85 no lançamento e teve uma única movimentação de venda, mesmo após os três reenvios. [Histórico com recibos](evidencias/depois/quitado-em-partes.png)
