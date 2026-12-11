# Segunda auditoria P64.38.3

A base técnica é `ef4b948c292a887fae1d9ea4829352f58287e9e6`. Gestão mantém o checkpoint em produção `61d755520fcd09e9ce177616f92e848ccd0dc0fd`.

## Imagem e implantação

O artefato OCI do Auto QA traz `imagem.json` e `SHA256SUMS.txt`. Valide o SHA-256 do arquivo antes da importação. Compare o digest do manifesto OCI e o digest da configuração. O CI compara o digest da configuração OCI ao ID carregado e testado por Docker. O manifesto Web deve servir o SHA Git da candidata.

Valide o vhost em ambiente isolado com o perfil de Gestão. Confira o 403 esperado na abertura direta pelo HTTP, a mensagem informativa na UI, o cadastro permitido, a prontidão com JSON e o acesso sem autenticação a rotas privadas. Antes da janela de implantação, confira a cópia externa mais recente e restaure em Mongo isolado. Revise índices, alterações de schema e a compatibilidade do aplicativo anterior com a base atual. Registre o digest, o vhost, o perfil do Print Agent e o horário de corte. A autorização de promoção permanece separada.

Em rollback, preserve as operações criadas na janela de implantação e reative a imagem e configuração prévias. Revalide prontidão, autenticação e bloqueio comercial. Uma reversão de dados exige reconciliação e decisão específica. [Plano de rollback](PLANO-ROLLBACK.md)

## Backup de Gestão

`deploy/vps/restore-gestao-audit.sh` recebe uma captura de Gestão do remoto criptografado e o ID de uma imagem MongoDB local. Confere o hash do arquivo e preserva a cópia somente num diretório temporário privado. A restauração usa MongoDB sem rede, portas publicadas ou volume operacional. A saída apresenta horário UTC, digest e contagens de coleções, registros, índices e preços numéricos. O manifesto legado contém um hash de arquivo. A comparação de conteúdo com o banco no instante da captura depende de um inventário de origem feito no mesmo instante.

Para medir o RPO, use o horário da captura anterior e o horário em que a seguinte foi verificada remotamente. Registre lacunas, falhas e idade da última captura no momento da medição. O objetivo é 900 segundos.

Para retirar a dependência do cliente compartilhado do Google Drive, configure um cliente OAuth dedicado no projeto autorizado e um remoto separado com escopo mínimo compatível com a pasta de backup. Valide leitura, gravação, hash e restauração num prefixo de teste. Meça o RPO em paralelo com o agendamento atual antes de uma troca autorizada. Mantenha os remotos e credenciais fora dos logs e artefatos.

## Dependências Desktop

A atualização aplica `minimatch` 11.0.12 exclusivamente ao intervalo afetado a partir da versão 7 e conserva as versões legadas não abrangidas por esses advisories. Os dez alertas moderados restantes do npm apontam para um advisory em `glob` e propagação pela árvore de empacotamento. A versão antiga de `glob` é usada por ferramentas com a API de callback. A troca forçada para a versão corrigida muda a API e exige validação específica da cadeia de build. Essa resolução tem zero alertas altos ou críticos. [Glob](https://github.com/advisories/GHSA-c6wh-w8c3-cv3g) · [Minimatch 1](https://github.com/advisories/GHSA-g3hv-75wg-m249) · [Minimatch 2](https://github.com/advisories/GHSA-c859-jr93-m5j4)

## Sessão única de aceites físicos

| Estação | Sequência de aceite | Evidência |
|---|---|---|
| Windows com Epson TM‑T20X/HF2 | Conferir SHA, versão e assinatura do instalador e do agente em uso. Validar instalação e autoinício, escalas 100% e 125%, pareamento em HTTPS, revogação, fila persistente e reenvio com o mesmo identificador. Com autorização de impressão, observar cortes separados e recuperar uma falha na segunda via. | Hash do binário, logs sem credenciais, número de vias e resultado sem duplicação. |
| Android | Instalar a PWA no Chrome, abrir em retrato e paisagem, usar toque e teclado e validar operação fictícia com perda e retorno de rede. | Modelo, versão, screenshots e reconciliação de pedido e fila. |
| iPhone | Adicionar a PWA à tela inicial via Safari, usar retrato e paisagem, teclado e toque, validar retomada após segundo plano e interrupção de rede. | Modelo, versão iOS, screenshots e reconciliação de pedido e fila. |

Distribuição oficial do Windows exige assinatura Authenticode de confiança com carimbo de tempo, além de verificação do executável e do canal de atualização. Use certificado da organização ou serviço de assinatura custodiado. O instalador de teste e os aceites físicos históricos só servem como evidência para os binários que foi possível identificar.
