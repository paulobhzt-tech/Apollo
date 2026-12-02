# Testes e artefatos

O build Web/PWA foi gerado na revisão de aplicação `b75e7a770a795e1ceda2b5bce0c9eb0f9901f0a0`. O manifesto contém 37 arquivos. As revisões posteriores acrescentam testes e evidências. A estação de teste usa Node 24.22.3, npm 11.19.1, Python 3.12.14, Chromium 156 e MongoDB 7.0.48. [Manifesto](evidencias/manifesto-web.json) · [Verificação no servidor local](evidencias/verificacao-web.json)

| Área | Resultado |
| --- | --- |
| Frontend | 72 testes unitários passaram. |
| Backend | 90 testes locais passaram em pagamentos, concorrência, lotes, união de mesas e transições KDS. Os três casos inicialmente pulados foram executados depois em namespace fictício compatível. A bateria do repositório também passou em CI. [CI](https://github.com/paulobhzt-tech/Apollo/actions/runs/46907380892) |
| Geometria | Chromium verificou 182 combinações em cada fluxo de Mesas e Recebimento. Uma rodada intermediária encontrou medições durante a transição de viewport. O teste passou novamente após aguardar a geometria se estabilizar. [Reexecução](evidencias/geometria.log) |
| Operação e mobile | Chromium passou no rascunho, F3, revisão de pedido e cinco larguras de 320 a 430 px. Garçom enviou pedido e recebeu HTTP 403 no acesso administrativo ao estoque. |
| Navegação | A alternância do menu lateral persistiu após recarregar. O painel exibiu a mesa real do banco fictício e o atendimento mostrou rascunho separado do total confirmado. |
| Troco | A API gravou R$ 79,00 de total, R$ 100,00 recebidos em dinheiro e R$ 21,00 de troco. [Teste](../../tests/e2e/p6423-approved-interface.spec.ts) |
| Smart Sync e impressão | Passaram revogação de terminal, confirmação do recibo original após perda de resposta e impressão simulada para o setor vinculado. [Log](evidencias/operacoes.log) |
| KDS | O pedido fictício passou de novo a preparo, pronto e entregue. O cartão apareceu na coluna de entregas recentes. [Registro](evidencias/kds.log) |
| PWA | Chromium verificou service worker, cache público, navegação offline e recuperação após reconexão. |
| Segurança | A compilação e as verificações de segurança passaram em CI. [Execução](https://github.com/paulobhzt-tech/Apollo/actions/runs/46907380810) |
| Docker | Empacotamento e rollback no laboratório passaram. [Execução](https://github.com/paulobhzt-tech/Apollo/actions/runs/46907393609) · [Pacote](https://github.com/paulobhzt-tech/Apollo/actions/runs/46907393609/artifacts/15616024344) |
| Windows | O instalador de teste e a instalação limpa em Windows virtual passaram na revisão final. [Execução](https://github.com/paulobhzt-tech/Apollo/actions/runs/46907403194) · [Instalador de teste](https://github.com/paulobhzt-tech/Apollo/actions/runs/46907403194/artifacts/15618223870) |
| Firefox, WebKit e Android | Firefox e WebKit encontraram um teste que abria a comanda antes de concluir o login do garçom. A correção passou em Chromium com perfil Pixel 7. A nova rodada de CI ainda está em execução. Os dispositivos físicos e o teste de paisagem completo seguem pendentes. [Rodada anterior](https://github.com/paulobhzt-tech/Apollo/actions/runs/46907380786) · [Nova rodada](https://github.com/paulobhzt-tech/Apollo/actions/runs/46908475301) |

A primeira execução do cenário de navegação encontrou a mesa já aberta por outra regressão e obteve HTTP 400 ao pedir nova abertura. O teste passou após ler o estado real da mesa e abrir somente quando necessário. [Execução inicial](evidencias/e2e-primeira-rodada.log) · [Reexecução](evidencias/e2e-reexecucao.log)
