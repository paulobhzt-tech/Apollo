# Apollo Auto QA

Com Docker Desktop ou Docker Engine ativo, instale os pacotes com `npm --prefix tests ci`. Instale o navegador em `tests` com `npx playwright install chromium`. Execute na raiz `npm --prefix tests run qa:full`. No Windows, `APOLLO_QA_CHANNEL=msedge` seleciona o Edge já instalado se definido no ambiente.

A rotina exige as imagens locais `mongo:7.0.16` e a candidata oficial. Aceita `APOLLO_QA_IMAGE` e `APOLLO_QA_SHA` para um build de teste identificado. O runner cria um projeto descartável em loopback, confere a prontidão e o SHA servido e não recebe uma URL de produção para execução. A limpeza afeta somente os contêineres e a rede criados pela execução.

No CI, Chromium, Firefox e WebKit usam bancos separados e cada resultado reprovado deixa o workflow com falha. Não há deploy ou merge no workflow. A política de branch deve exigir o check para torná-lo obrigatório numa promoção.

O diretório local `tests/test-results/apollo-autoqa-*` guarda resumo JSON e Markdown, relatório HTML, captura e trace quando o navegador falhar. Os artefatos de CI publicam apenas os resumos. O inventário identifica rotas declaradas e conta controles, e os cenários exercitam uma amostra explícita desses controles. Alias, rotas com parâmetros, zoom do sistema e interação física requerem evidências próprias.

Abra `index.html` localmente para consultar as etapas e os totais reportados por Playwright e pytest. Use `SHA256SUMS.txt` para verificar o painel e os resumos. Capturas e traces ficam no relatório Playwright local. Os arquivos enviados ao GitHub contêm somente o painel, os resumos e seu manifesto.

O cenário de Gestão usa um proxy HTTP local com respostas controladas. Ele confere o 403 da abertura e a orientação em português quando não há aviso prévio. Com o aviso publicado, verifica o bloqueio do controle e mantém disponível o cadastro. O cenário operacional separado abre uma mesa pela interface, repete um pedido com a mesma referência e reconcilia vendas, estoque e fechamento no banco fictício.

O ensaio curto do restaurante reutiliza o roteiro de homologação em outra réplica MongoDB, em uma rede Docker interna sem portas publicadas. O relatório inclui a diferença por caixa, as baixas de insumo, os tickets e os aceites do spooler simulado. A pasta local `restaurante/result` contém os resultados do reinício, da restauração fictícia e de seus manifestos. O ensaio curto não equivale ao ensaio de oito horas nem ao backup externo da base de Gestão.

O job `dependency-audit` consulta os advisories do npm e reprova a execução em gravidade alta ou crítica. Usa o lockfile do frontend para as dependências de produção e o lockfile do Desktop incluindo Electron e o empacotamento.
