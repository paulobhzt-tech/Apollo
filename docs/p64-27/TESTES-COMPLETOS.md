# Testes locais e artefatos

A revisão funcional `49af9b0a676ee9db90f6f0f03bbb64b82f4d4a98` foi compilada e executada em Linux, com Node 24, Python 3.12, MongoDB 7 replicado, HTTPS em loopback e banco fictício. O manifesto Web foi verificado em todos os 103 arquivos.

| Bateria | Aprovados | Reprovados | Ignorados |
| --- | ---: | ---: | ---: |
| Backend e integração, incluindo suíte HTTP e restauração descartável | 527 | 0 | 0 |
| Frontend, Vitest | 72 | 0 | 0 |
| Chromium, Playwright | 6 | 0 | 0 |

O Playwright cobriu perda da resposta após commit, cadastro e revogação de terminal, 182 pares de resolução e zoom, captura de doze módulos, quitação independente com estorno e modo maximizado do balcão. A primeira tentativa encerrou com 2 casos aprovados e 4 falhas de configuração do helper de MFA nos casos administrativos. O reteste com o helper de laboratório corretamente habilitado passou os cinco casos repetidos. O caso de perda da resposta passou na primeira execução.

[Manifesto Web verificado](evidencias/build-integrity.json) · [Capturas](PREVIAS-VISUAIS.md)

O caso transacional do balcão confirma que uma prévia desatualizada não grava venda ou movimento, a confirmação válida movimenta estoque uma vez, e o reenvio depois de outra alteração de preço retorna o pedido original. O teste de valores fracionários cobre arredondamento de meio centavo e exclusão de itens cancelados.

A revisão dos arquivos de CI passou no Actionlint. A CI organiza os jobs de navegador, Docker, instalador Windows em canal de teste, Print Agent e restauração fictícia. Resultados remotos devem ser conferidos pelo SHA da execução.

[Execuções de GitHub Actions](https://github.com/paulobhzt-tech/Apollo/actions?query=branch%3Afeat%2Fp64-27-finalizacao-operacional-definitiva)


## Segunda revisão funcional

O SHA `cb123f534c67cee361aa63adf759692097f49682` unificou o cálculo de quantidades fracionárias entre a prévia, a divisão, a junção de mesas e a quitação. Nessa revisão passaram 527 testes de backend, 72 de frontend e sete casos de Chromium, incluindo atendimento mobile emulado, interrupção HTTPS do PWA, perda de resposta e quitação independente. O manifesto Web de 103 arquivos também foi verificado. [Manifesto da segunda revisão](evidencias/build-integrity-centavos.json)

A carga progressiva da primeira revisão executou 30 segundos por fase, em Linux com banco fictício separado.

| Sessões | Leituras | P95 | Erros HTTP e desconexões |
| ---: | ---: | ---: | ---: |
| 10 | 2.446 | 78 ms | 0 |
| 30 | 6.396 | 102 ms | 0 |
| 50 | 8.373 | 154 ms | 0 |
| 100 | 10.408 | 291 ms | 0 |

As 50 requisições financeiras simultâneas produziram 25 vendas únicas e 25 reenvios do recibo, com estoque de 100 para 75 e diferença de caixa de R$ 0,00. [Métricas da carga](evidencias/carga-local.json)

O ensaio de seis operadores da segunda revisão incluiu dois caixas, três garçons, administrador, filas fictícias de cozinha e bar, reenvio offline, recuperação após reinício do backend e R$ 0,00 de diferença nos dois caixas. Os aceites de impressão do ensaio vieram de agentes fictícios. [Resultado do ensaio](evidencias/seis-operadores.json)

## Correção de acesso

A matriz da revisão anterior registrou interceptação intermitente do botão Entrar por uma camada invisível do diálogo. O SHA `796e6745d57135f51b6c3125d6f7450f41ebd613` mantém o foco no formulário e usa a camada de fundo já visível para o diálogo de login. Validação em Chromium aprovou clique em desktop, clique a 175% em 800 × 600, toque em Pixel 5 emulado e cinco regressões de PWA, MFA, garçom mobile e balcão. Os 72 testes Vitest passaram e os 103 arquivos do build foram verificados. [Manifesto dessa revisão](evidencias/build-integrity-login.json) · [Matriz remota dessa revisão](https://github.com/paulobhzt-tech/Apollo/actions/runs/47051575229)

A matriz remota da revisão de login registrou Chrome 12, Edge 12, Firefox 8, WebKit 8, Android emulado 6 e Chromium 17 testes aprovados, mais quatro cenários de interrupção HTTPS em Chromium. A compilação dos pacotes e o instalador virtual Windows 2022/2025 passaram no mesmo SHA. [Matriz remota](https://github.com/paulobhzt-tech/Apollo/actions/runs/47051575229)


A comparação de desempenho da revisão de login encontrou uma falha no script de medição, que referenciava a API de tempo do Node dentro do navegador. O ajuste em `1c64b1df9d857599df8e0d62f0762284b6a096b8` usa `window.performance` no navegador. O reteste local passou tanto na P64.32 quanto na candidata. Na amostra com CPU do navegador limitada a 4×, o JavaScript inicial observado foi de 1.640.641 para 614.134 bytes. A abertura inicial do PDV e de Mesas foi mais lenta na candidata nessa amostra. [Métricas da comparação](evidencias/desempenho-lite.json) · [Manifesto final do build Web](evidencias/build-integrity-final.json)

O diagnóstico `Page.getInstallabilityErrors` do Chromium Linux retornou zero erros para o build final servido por HTTPS no laboratório. A instalação e o uso em aparelhos físicos continuam como etapas de homologação. [Diagnóstico de instalabilidade](evidencias/pwa-instalabilidade.json)

## CI do SHA final do código

O [workflow final](https://github.com/paulobhzt-tech/Apollo/actions/runs/47052971482) terminou com sucesso. A bateria em Chromium registrou 17 casos funcionais, quatro casos de interrupção HTTPS e dois casos de comparação de desempenho. A matriz completa somou 69 execuções Playwright aprovadas. Os 527 testes de backend também passaram no job Chromium, com zero testes ignorados na bateria descartável.

## Branch de consolidação

| Execução | Resultado observado |
| --- | --- |
| Compilação Web/PWA e manifesto | Aprovada. Build funcional `3a00c95321fa29be1d9d5d3f94a2547bc0908548`. |
| Bateria local em réplica MongoDB descartável | [527 testes e 3 subtestes aprovados](evidencias/consolidacao/backend-resumo.txt). Resultado dos quatro grupos: 492, 5, 23 e 7. |
| Chromium nos dois temas, atalhos e estações operacionais | Seis testes aprovados na repetição. A comparação de Pix foi ignorada nessa rodada porque requer bancos separados para cada lado. |
| Primeiras execuções no Chromium | Duas auditorias pararam no login antes da configuração da fixture MFA. O primeiro teste de contraste falhou ao tentar selecionar o tema pelo armazenamento do navegador. O teste passou após selecionar o tema pelo menu do Apollo. Uma execução parcial foi interrompida por falta de disco. |
| Rollback Docker, bundle e empacotamento | [CI aprovada no build funcional](https://github.com/paulobhzt-tech/Apollo/actions/runs/47142214741). |
| Backup e restauração | [Restauração MongoDB local aprovada](evidencias/consolidacao/restore-resumo.txt) e [CI de backup externo fictício aprovada](https://github.com/paulobhzt-tech/Apollo/actions/runs/47142214562). |
| Segurança e compilação | [CI aprovada no build funcional](https://github.com/paulobhzt-tech/Apollo/actions/runs/47142214653). |
| Print Agent | [CI Windows aprovada no build funcional](https://github.com/paulobhzt-tech/Apollo/actions/runs/47142214618). |
| Carga 10, 30, 50 e 100 sessões | Workflow habilitado para a revisão `fd07d18cf3a19068adcf1ca54634fe6e15bd0a97`. [Execução e evidências](https://github.com/paulobhzt-tech/Apollo/actions/runs/47142795074). |
| Matriz de geometria no Chromium | 182 pares por fluxo em mesas e recebimento, nas sete resoluções, com zoom de 50% a 175% em passos de 5%. Passaram também os testes de cinco larguras de atendimento e Garçom Mobile. [Resultados](evidencias/consolidacao/geometria-resumo.txt) |
| Carga local progressiva | 30 s por nível. p95 de 51, 181, 300 e 579 ms em 10, 30, 50 e 100 sessões. Zero erros e desconexões. 50 requisições financeiras concorrentes, 25 vendas únicas, 25 reenvios, diferença de R$ 0,00. [Resultados e amostras de recursos](evidencias/consolidacao/) |
| Instalador experimental | [Geração, instalação e abertura no Windows Server 2025 e instalação limpa no Windows Server 2022 aprovadas na CI](https://github.com/paulobhzt-tech/Apollo/actions/runs/47142795221). Authenticode registrou `NotSigned`. |
| Primeira rodada da matriz de navegadores no GitHub | Seis perfis falharam na pré-condição de tema do teste de contraste. A revisão seguinte passou a selecionar o tema pelo menu do Apollo. [Resultado da primeira rodada](https://github.com/paulobhzt-tech/Apollo/actions/runs/47142214457) |
| Offline HTTPS no Chromium | Interrupção de transporte e recuperação aprovadas. Rascunhos do administrador e do caixa foram recuperados após a queda. O garçom parou na pré-condição em banco reutilizado, com mesa de fixture ocupada, e passou em banco recém-semeado. [Resultados](evidencias/consolidacao/offline-resumo.txt) |
| Restaurante integrado | Dois caixas, três garçons e um administrador. Passaram transferências, repetição de operações e preservação de recibos após o reinício do backend. Três pedidos pagos somaram R$ 45,00 e os dois caixas fecharam com diferença de R$ 0,00. [Resultado](evidencias/consolidacao/seis-operadores.json) |
| Reinício do MongoDB | Contagens de pedidos, recibos, tickets e estoque coincidiram [antes](evidencias/consolidacao/mongo-antes-reinicio.json) e [depois](evidencias/consolidacao/mongo-apos-reinicio.json). O backend recuperou a conexão. |
| Quitação autônoma | Passou no Chromium usando API e interface. Dois caixas liquidaram cotas independentes, com pagamento parcial, misto, reenvio, estorno e baixa única de estoque. [Resultado](evidencias/consolidacao/quitacao-resumo.txt) |
| Matriz final no GitHub Actions | Aprovada nos seis perfis: Chromium, Firefox, WebKit, Android emulado, Chrome e Edge. O Chromium aprovou também a interrupção HTTPS, a carga progressiva e a comparação com a versão anterior. [Resultado final](https://github.com/paulobhzt-tech/Apollo/actions/runs/47142795074) |
