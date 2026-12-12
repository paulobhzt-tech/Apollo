# Apollo PDV 3.0.1 • P64.38.4 • 12/12/2026

**Parecer C.** Operação comercial bloqueada. Origem c0c6630f7f26c8256d5e6fd254dc90cefedc5ce8. Permanecem os [11 aceites físicos](../p64-38-3/ENCERRAMENTO-FISICO-20261212.md), incluindo mesas, comandas, KDS de cozinha e bar, impressão automática e baixa automática de estoque conforme confirmação do proprietário. Sem repetição física, alteração funcional, ativação comercial ou mudança de DNS. Combos adiados. As 76 referências, ensaios longos e 32 restaurações históricas conservam os limites das evidências originais.

## Prova de recuperação em laboratório

[Execução 49019651429](https://github.com/paulobhzt-tech/Apollo/actions/runs/49019651429) no commit ec7e46efb65a3392206cf384ac7d599370ea839e. O runner autenticado superou a recusa de download no Cloud. O primeiro carregamento não resolveu a referência pelo ID de configuração. O script passou a usar a tag carregada e conferir identidade por configuração ou manifesto. O primeiro retorno experimental 79f81e0 foi descartado para o plano porque o QA de origem falhou.

- ops/p64384/recover.sh verifica três ZIPs com hashes fixados, manifestos internos e identidade OCI. Candidata original 96b41ee, digest sha256:17ccda763a159d59aed25b3d8b92d3dcabed1258f940a2d194320c783f3eafed. Retorno de laboratório 0b4eb87, QA 48811263893. Os dois commits diferem no roteador de backup e seu teste. Nenhuma recompilação.
- Instalador do run 48968878420, fonte 07d5729, SHA-256 do executável ea1e7e7fd90ee21b5f017cafaabc331184103bdc59b96206bf27a49335e3f4ce. O ZIP passou, assim como o smoke anterior Windows 2022. Sem nova atestação de assinatura ou leitura do worker instalado. A linha 7df0177 de impressão inclui alterações de interface e ferramentas ausentes na candidata. Conferir o manifesto da instalação física antes de substituir qualquer componente.
- ops/p64384/lab.sh exercitou versão anterior, checkpoint Mongo, candidata, reinício, retorno e recuperação em outra base. Conferiu API, prontidão, índices, commit e hash do index em cada fase. 18 documentos restaurados, zero falhas. ops/p64384/restore.sh recuperou dois lançamentos fictícios e reaplicou o terceiro duas vezes por ID. Saldo final de R$ 23,00, diferença zero. Confirmado também em Docker local sem rede. Nenhum dado operacional usado.
- O pacote é reproduzível enquanto os artefatos estiverem disponíveis no GitHub. A execução baixa os arquivos em runner temporário. Falta custódia permanente dos binários e identificação da imagem anterior efetiva da VPS.

## Infraestrutura e recuperação do proprietário

DNS recursivo separou raiz/www de final/lab. NS dns3 e dns4 da HostGator. Cloud registrou 503 por timeout no primeiro par. GitHub não recebeu HTTP em 12 s nesses dois nomes. Ambos observaram 403 no final e 200 no lab. O relato de ready na loja é compatível com restrição por origem, a confirmar nos logs. O GitHub verificou HTTPS de final e lab, certificados Let's Encrypt até 11/03/2027 e 06/03/2027 respectivamente. A etapa pública coleta observações, inclusive erros. Seu sucesso não aprova disponibilidade.

Drive confirmou 290403174 bytes e hash correspondente aos dois manifestos. O limite de 268435456 bytes impediu a transferência. O utilitário conferir-copia.py requer Python 3.11+, 7-Zip local e terminal privado. Validada a rejeição de tamanho errado. Sem prova de abertura ou restauração do 7z. O timer de laboratório versionado agenda 15 minutos e o fluxo prevê age e releitura externa. Faltam estado real, retenção, alertas, restauração recente e independência das estações.

## Continuidade e interrupção

1. Após autenticação e identificação da VPS, conferir VPS_IPV4 pelo painel e executar auditar-host.sh em sessão privada. Script de leitura com sintaxe validada, ainda sem execução remota. Conferir logs do vhost na hora dos GETs, regras de acesso, upstream, volumes e espaço. Preservar restrições legítimas. Verificar gestor ACME, cadeia raiz/www, desafio, agendamento e hooks antes de simular renovação. Não alterar DNS.
2. Validar o 7z em cópia protegida, conferir criptografia por item e restaurar sem rede, pagamentos ou impressão. Comparar bancos, índices, manifestos, perfis e catálogo sem reimportar. Verificar capturas externas e intervalos reais com estações desligadas.
3. Antes de janela autorizada, preservar configuração, DNS, certificados, imagens, perfis, filas, saldos e backup recente restaurável. Exigir identidade de todos os componentes e reconciliação por ID. Sem liberação automática. A automação cobre apenas o laboratório descartável.
4. Se houver falha TLS, prontidão, backup, diferença de caixa, estoque ou duplicação, suspender a mudança. Preservar deltas e evidências. Voltar à imagem e configuração anterior compatível do próprio destino. Reconciliar em cópia antes de qualquer reversão de banco. DNS, dados reais e produção exigem autorização específica.
5. Nenhum serviço persistente instalado. Retomar a partir deste checkpoint. Para desfazer a automação, reverter somente os commits experimentais correspondentes preservando o histórico. Não apagar backups.

## Validação das janelas • complemento de 12/12/2026

A [matriz de rotas](https://github.com/paulobhzt-tech/Apollo/actions/runs/49020136714) executou a imagem homologada, sem recompilar. Em Chromium, Firefox e WebKit, 32 de 32 rotas visitadas, dez dimensões de tela por rota e 17 cenários Playwright aprovados por navegador. O inventário contou 1.908 ocorrências de controles por motor, incluindo elementos comuns a várias páginas. Foram verificados o login, transbordamento horizontal, falhas JavaScript e respostas de servidor 5xx durante o percurso. Os 75 testes Vitest de 13 arquivos passaram.

A primeira execução ficou vermelha no Apache do Chromium. O verificador usava o HEAD de testes para comparar o manifesto do pacote original. A correção 593fc19 exige que a revisão informada seja ancestral e que frontend, backend, Dockerfile e .dockerignore sejam idênticos. A [revalidação do Chromium e Apache](https://github.com/paulobhzt-tech/Apollo/actions/runs/49020660012) passou. A etapa unitária já aprovada foi omitida nessa repetição direcionada.

A [bateria complementar Chromium](https://github.com/paulobhzt-tech/Apollo/actions/runs/49020262999) aprovou mais 13 cenários, sem falhas, intermitências ou casos ignorados. Inclui MFA, perda de resposta, agente de impressão simulado, Smart Sync, 182 pares de resolução e zoom, atalhos, Auto Fit, balcão, mesas, caixa, estoque, vendas, KDS, Lite e aviso de backup. O backend passou em 254 casos de regressão, 23 de pagamentos, 39 de operação e 5 de restauração, sem somar repetições entre motores.

Nenhum defeito funcional reproduzido nesses cenários. O inventário não comprova acionamento individual de cada controle, combinação de permissão, modal ou periférico. Os testes usaram dados fictícios. Permanecem os bloqueios de infraestrutura e recuperação documental acima. Nenhum processo de validação precisa permanecer ativo para preservar o histórico.
