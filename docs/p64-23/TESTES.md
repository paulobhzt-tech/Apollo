# Testes e artefatos

O build Web/PWA foi gerado na revisão de aplicação `b75e7a770a795e1ceda2b5bce0c9eb0f9901f0a0`. O manifesto contém 37 arquivos. As revisões posteriores acrescentam testes e evidências. A estação de teste usa Node 24.22.3, npm 11.19.1, Python 3.12.14, Chromium 156 e MongoDB 7.0.48. [Manifesto](evidencias/manifesto-web.json)

| Área | Resultado |
| --- | --- |
| Frontend | 72 testes unitários passaram. |
| Backend | 90 testes locais passaram em pagamentos, concorrência, lotes, união de mesas e transições KDS. Os três casos inicialmente pulados foram executados depois em namespace fictício compatível. A bateria do repositório também passou em CI. [CI](https://github.com/paulobhzt-tech/Apollo/actions/runs/46907380892) |
| Geometria | Chromium verificou 182 combinações em cada fluxo de Mesas e Recebimento. |
| Operação e mobile | Chromium passou no rascunho, F3, revisão de pedido e cinco larguras de 320 a 430 px. Garçom enviou pedido e recebeu HTTP 403 no acesso administrativo ao estoque. |
| Navegação | A alternância do menu lateral persistiu após recarregar. O painel exibiu a mesa real do banco fictício e o atendimento mostrou rascunho separado do total confirmado. |
| Troco | A API gravou R$ 79,00 de total, R$ 100,00 recebidos em dinheiro e R$ 21,00 de troco. [Teste](../../tests/e2e/p6423-approved-interface.spec.ts) |
| PWA | Chromium verificou service worker, cache público, navegação offline e recuperação após reconexão. |
| Segurança | A compilação e as verificações de segurança passaram em CI. [Execução](https://github.com/paulobhzt-tech/Apollo/actions/runs/46907380810) |
| Docker | Empacotamento e rollback no laboratório passaram. [Execução](https://github.com/paulobhzt-tech/Apollo/actions/runs/46907393609) |
| Windows | A primeira revisão passou no instalador de teste e na instalação limpa em Windows virtual. A revisão final tem execução própria. [Primeira execução](https://github.com/paulobhzt-tech/Apollo/actions/runs/46906990850) · [Revisão final](https://github.com/paulobhzt-tech/Apollo/actions/runs/46907403194) |
| Firefox, WebKit e Android | Matriz de CI solicitada para a revisão final. Os dispositivos físicos e o teste de paisagem completo seguem pendentes. [Execução](https://github.com/paulobhzt-tech/Apollo/actions/runs/46907380786) |

A primeira execução do cenário de navegação encontrou a mesa já aberta por outra regressão e obteve HTTP 400 ao pedir nova abertura. O teste passou após ler o estado real da mesa e abrir somente quando necessário. [Execução inicial](evidencias/e2e-primeira-rodada.log) · [Reexecução](evidencias/e2e-reexecucao.log)
