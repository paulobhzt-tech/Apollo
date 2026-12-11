# Apollo Auto QA

Com Docker Desktop ou Docker Engine ativo, instale os pacotes com `npm --prefix tests ci`. Instale o navegador em `tests` com `npx playwright install chromium`. Execute na raiz `npm --prefix tests run qa:full`. No Windows, `APOLLO_QA_CHANNEL=msedge` seleciona o Edge já instalado se definido no ambiente.

A rotina exige as imagens locais `mongo:7.0.16` e a candidata oficial. Aceita `APOLLO_QA_IMAGE` e `APOLLO_QA_SHA` para um build de teste identificado. O runner cria um projeto descartável em loopback, confere a prontidão e o SHA servido e não recebe uma URL de produção para execução. A limpeza afeta somente os contêineres e a rede criados pela execução.

No CI, Chromium, Firefox e WebKit usam bancos separados e cada resultado reprovado deixa o workflow com falha. Não há deploy ou merge no workflow. A política de branch deve exigir o check para torná-lo obrigatório numa promoção.

O diretório local `tests/test-results/apollo-autoqa-*` guarda resumo JSON e Markdown, relatório HTML, captura e trace quando o navegador falhar. Os artefatos de CI publicam apenas os resumos. O inventário identifica rotas declaradas e conta controles, e os cenários exercitam uma amostra explícita desses controles. Alias, rotas com parâmetros, zoom do sistema e interação física requerem evidências próprias.
