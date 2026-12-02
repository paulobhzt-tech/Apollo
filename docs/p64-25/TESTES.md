# Testes da candidata

Oito casos unitários do rateio passaram em execução local, sem servidor MongoDB ou carga concorrente. Os testes abrangem centavos residuais, item indivisível, percentuais, valores, percentuais inválidos e saldo insuficiente para distribuir um centavo por pessoa.

- [Backend, frontend, desktop e restauração](https://github.com/paulobhzt-tech/Apollo/actions/runs/46919295798)
- [Chromium, Firefox, WebKit e Android emulado](https://github.com/paulobhzt-tech/Apollo/actions/runs/46919295867)
- [Carga e dois caixas](https://github.com/paulobhzt-tech/Apollo/actions/runs/46919295797)
- [Instalador e smoke virtual](https://github.com/paulobhzt-tech/Apollo/actions/runs/46919296052)

A captura Chromium registra 2.184 verificações de largura global, em sete resoluções e 26 níveis de zoom para cada módulo. O teste de geometria dos fluxos críticos permanece separado e verifica ações em Mesa e Recebimento. A cobertura de foco, toque, retrato e paisagem em todos os módulos é uma pendência.

A bateria principal passou no SHA da candidata. A rodada anterior da mesma divisão passou em 24 cenários Chromium, incluindo rateio de uma porção indivisível sem alterar pedido ou estoque. [Prova da divisão no navegador](https://github.com/paulobhzt-tech/Apollo/actions/runs/46919013582)

A candidata passou em 502 testes de backend e três subtestes na bateria descartável. O Chromium passou nos 24 cenários, incluindo as 2.184 verificações de largura global e a geometria específica de Mesas e Recebimento. [Resumo confirmado](evidencias/resumo-testes.json)
