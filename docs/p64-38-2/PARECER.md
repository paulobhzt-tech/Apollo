# P64.38.2 · Parecer C de liberação operacional

Em 9 de dezembro de 2026, a liberação da Espeteria Churras Burguer permaneceu **bloqueada**. A candidata técnica foi testada no SHA `61d755520fcd09e9ce177616f92e848ccd0dc0fd`, na branch `feat/p64-38-2-recuperacao-definitiva-liberacao-operacional`, a partir da base exigida `d058093b9ae819c3acb1f09b103d64d96d6614a5`. A publicação foi limitada à branch experimental. [Candidata](https://github.com/paulobhzt-tech/Apollo/commit/61d755520fcd09e9ce177616f92e848ccd0dc0fd)

## Ensaio preservado da P64.38.1

O registro fornecido pelo proprietário informa 28.832,341 segundos monotônicos, 239 ciclos completos, 717 pedidos fictícios pagos, 717 recibos offline, 1.434 tickets KDS e 1.028 verificações financeiras com diferença de R$ 0,00. Informa também 24 restaurações integradas aprovadas, 1.095 hashes do host, 1.087 hashes do executor e 32 capturas periódicas com integridade SHA-256 confirmada. Os manifestos completos dessa execução ainda precisam ser anexados para conferência independente. O backup periódico permanece sem aceite de recuperação. As 37 entradas do manifesto versionado da P64.38 foram rechecadas e aprovadas. [Histórico](../p64-38-1/README.md) · [Manifesto versionado](../p64-38/MANIFESTO-SHA256.txt)

## Backup e recuperação

O código do ensaio original remove os bancos de cenário após cada ciclo e exige uma réplica vazia no início. Uma captura periódica independente da vida útil desses bancos podia encontrar a origem sem documentos. O restaurador padrão contava coleções, o que permitia aprovar arquivos com estrutura e sem os documentos esperados. A documentação anterior também registra que o timer histórico copiava outra origem. Os logs do host e os manifestos individuais são necessários para atribuir essas causas às 32 capturas históricas. [Executor](../../tools/p6431-endurance.py) · [Histórico da origem](../p64-38/BACKUP-RESTAURACAO.md)

Foi implementada uma réplica exclusiva, separada dos bancos descartáveis dos ciclos. O ensaio cria antes da primeira janela um conjunto fictício persistente em transação e grava a identificação única de cada janela. A rotina reutiliza o dump com oplog, a criptografia age, a transferência imutável, a releitura remota e o manifesto SHA-256. Em cada restauração, um MongoDB descartável compara o conjunto de coleções e todos os documentos com a referência esperada. Valores são conferidos em centavos e a janela impede que um arquivo anterior seja aceito. O executor registra commit, ID da origem, banco, MongoDB, imagem, horário, hash, resultado e duração. [Ensaio](../../deploy/vps/test-cloud-backup.sh) · [Verificação documental](../../deploy/vps/periodic-backup-fixture.js)

O teste curto passou no Cloud e foi repetido no CI no SHA da candidata. A recuperação local encontrou 1 pedido com dois pagamentos, 1 movimento de estoque, 1 recibo offline, 1 turno e 2 tickets, com R$ 25,00 pagos e diferença de R$ 0,00. O arquivo criptografado com SHA-256 `6ad902ed7660b9f4cab824a86aa8746e9df8b6cd333970db1f615c89b85e9257` foi recuperado em 4 segundos pelo restaurador. O teste negativo rejeitou o mesmo arquivo íntegro para uma janela posterior. O CI também aprovou a regressão SFTP herdada, que verifica corrupção, identidade de host divergente, retenção e recuperação de recibos. O SFTP desses ensaios estava no próprio executor. [Execução e artefato de evidência](https://github.com/paulobhzt-tech/Apollo/actions/runs/48383842767/artifacts/16324982027)

**Aceite da janela de oito horas em destino externo — 0 de 32 capturas comprovadas.** A tentativa de iniciar no Cloud foi interrompida antes da primeira captura por falta de espaço no armazenamento Docker. O destino externo independente, a custódia da chave privada e um executor com espaço para o ensaio contínuo seguem pendentes. Os resultados curtos e os hashes anteriores não contam para esse aceite.

## Matriz de homologação

| Área | Evidência obtida | Aceite operacional |
| --- | --- | --- |
| Apollo PDV, mesas, comandas, balcão e caixa | Testes de backend e frontend no CI e registro histórico do ensaio | Pendente de aceite integral |
| Apollo Access e Apollo Lite | Código preservado e job de painel comercial aprovado | Pendente de validação por perfil e fluxo |
| Garçom Mobile | Histórico e testes automatizados preservados | Pendente em dispositivo e operação real |
| Smart Sync, concorrência, perda de conexão, reenvio e reinício | Suítes de restauração e um ciclo do executor em CI aprovados. Recuperação de recibo e rejeição de janela incorreta comprovadas no backup curto | Pendente de aceite conjunto da candidata e dos dispositivos |
| Pagamentos mistos, PIX manual, divisão e estornos | Jobs de pagamentos e integração de pagamentos parciais aprovados. Reconciliação de R$ 0,00 no conjunto fictício restaurado | Pendente de conciliação funcional integral |
| Estoque e fichas técnicas | Movimento fictício preservado na restauração. Código e evidências anteriores mantidos | Pendente de baixa real por ficha e conferência de quantidades em fluxo operacional fictício |
| Cozinha, bar e KDS | Dois tickets fictícios recuperados integralmente | Pendente de aceite ponta a ponta com as filas e a impressão por setor |
| Financeiro e relatórios | Valor esperado preservado no teste curto e registro histórico de 1.028 verificações | Pendente de aceite integral de caixa e relatórios |
| Permissões e auditoria | Jobs de segurança de backend, painel comercial e frontend aprovados | Pendente de aceite dos perfis reais com dados fictícios |
| PWA Windows | Jobs desktop e Windows aprovados em CI | Instalação e uso presencial pendentes |
| PWA Android e iPhone | Pacote Web/PWA verificado no CI | Dispositivos físicos pendentes |
| Epson TM-T20X no Windows 11 | Compilação, recibo de teste e ciclo automatizado do candidato nativo em perfil descartável no Windows do CI | HF1–HF10 pendentes no equipamento da Espeteria, inclusive pareamento HTTPS autenticado, bobina 80 mm, duas vias, cortes, acentuação, retomadas, revogação e filas |
| Consumer | 76 nomes, IDs e hashes individuais da matriz coincidem com o manifesto histórico versionado. Os 69 links locais distintos da matriz resolvem | ZIP original e cotejo individual das telas, atalhos, fluxos e responsividade pendentes |
| Backup periódico externo e restauração | Teste curto SFTP aprovado. Rotina de 32 janelas implementada | 0 de 32 capturas externas verificadas |
| VPS, Docker, Apache, firewall, SSH, Fail2ban, capacidade e transferência | Consulta pública do laboratório bem-sucedida | Acesso ao host, pacote transferido e verificação pós-transferência pendentes |
| Domínio e e-mail | Laboratório respondeu HTTP 200 e readiness informou banco acessível e índices saudáveis. Domínio definitivo retornou HTTP 503. DNS público retornou MX com o próprio domínio, sem TXT SPF na raiz nem resposta para DMARC ou o seletor DKIM `default` | Certificado de origem, zona e seletor DKIM ativo a confirmar no provedor |
| Git e recuperação | Bundle da base verificado, branch publicada e rollback em Docker com banco fictício aprovado no CI | Rollback no host de destino pendente |

[Bateria de testes](https://github.com/paulobhzt-tech/Apollo/actions/runs/48383842725) · [Segurança e compilação](https://github.com/paulobhzt-tech/Apollo/actions/runs/48383842587) · [Print Agent em CI](https://github.com/paulobhzt-tech/Apollo/actions/runs/48383842754) · [Matriz Consumer](../p64-38/MATRIZ-76-REFERENCIAS.md) · [Roteiro Epson](../p64-38/EPSON-HOMOLOGACAO.md)

## Pacotes e instaladores

O CI compilou a imagem e verificou o manifesto Web/PWA para o SHA técnico. O artefato inclui a candidata, o pacote Web/PWA, a imagem de rollback da base, a saída do ensaio isolado e os respectivos manifestos internos. O SHA-256 do ZIP publicado pelo CI é `43e8a250b482e396b1572a3572aeb8b4521d011fd8e5ccdfb0d4a2f6a311e991`. A transferência à HostGator e a conferência no destino seguem pendentes. [Pacote de CI](https://github.com/paulobhzt-tech/Apollo/actions/runs/48383842767/artifacts/16324629638) · [Evidência do ciclo](https://github.com/paulobhzt-tech/Apollo/actions/runs/48383842767/artifacts/16323802772)

O CI Windows compilou e testou o instalador nativo em perfil descartável. O artefato da branch contém manifesto, hashes e resultado do ciclo automatizado. A distribuição do executável oficial depende de homologação física e autorização de publicação. [Evidências do candidato nativo](https://github.com/paulobhzt-tech/Apollo/actions/runs/48383842754/artifacts/16326590196)

## Retomada e evidências exigidas

1. Disponibilizar um executor isolado com Docker, Python 3, rclone, age, pelo menos espaço para a réplica e a restauração simultâneas e disponibilidade contínua por oito horas. Configurar o remoto externo exclusivo e a política de retenção no destino. Disponibilizar as referências de configuração e recuperação por meio seguro.
2. Executar a partir do SHA técnico, com os parâmetros externos já configurados no executor. Preservar o diretório de resultados e o prefixo externo do ensaio. O primeiro disparo ocorre após 15 minutos. Ao final, exigir 32 eventos `restored`, 32 registros de restauração, 32 pares de arquivo e manifesto no destino, diferença zero em todas as janelas e `periodic_passed` após pelo menos 28.800 segundos monotônicos.

   ```bash
   export APOLLO_PERIODIC_REMOTE='remoto:prefixo-exclusivo'
   export APOLLO_PERIODIC_RCLONE_CONFIG='/caminho/seguro/rclone.conf'
   export APOLLO_PERIODIC_IDENTITY='/caminho/seguro/identidade.age'
   export APOLLO_PERIODIC_RECIPIENT="$(age-keygen -y "$APOLLO_PERIODIC_IDENTITY")"
   bash deploy/vps/test-cloud-backup.sh --periodic /caminho/seguro/evidencias-p64382
   ```

3. Conferir o host HostGator em leitura com acesso autorizado. Inventariar capacidade, swap, armazenamento, software, rede, certificados e registros completos de e-mail. Comparar o SHA-256 do pacote antes e depois de transferi-lo a um diretório isolado. Confirmar a origem efetiva do timer e reconciliar os logs das capturas históricas.
4. Reservar a Epson, o Windows 11, um Android e um iPhone para a homologação física. Usar credencial descartável e perfis do laboratório, testar ambas as filas e preservar pendências. Anexar o ZIP original das referências para validação byte a byte e completar o cotejo individual.
5. Após aprovação integral e autorização explícita, fixar a imagem pelo digest, revisar configuração e permissões, implantar em ambiente isolado, rodar as verificações de prontidão no laboratório e registrar o plano aprovado de mudança para o domínio definitivo. Preservar DNS de e-mail e manter o pacote e a configuração anteriores disponíveis. [Guia de implantação](../p64-38/GUIA-IMPLANTACAO.md)

## Rollback

O CI ensaiou a troca para a imagem anterior e a restauração de dados fictícios. O checkpoint Git contém a base `d058093b9ae819c3acb1f09b103d64d96d6614a5`. O bundle local foi verificado e teve SHA-256 `1147641528a1cfa874936c891515efb2ce9204fb368f0d60c6e7fcb12b7820c1`. Para reverter um ensaio no host autorizado, parar o agendamento experimental, aguardar a captura em andamento, preservar logs, arquivos e manifestos e voltar à imagem e configuração do checkpoint pelo digest. Validar a prontidão no laboratório. Em caso de dúvida sobre dados, restaurar primeiro em instância isolada e reconciliar documentos e operações pendentes antes de qualquer ação no banco operacional. Para o Print Agent, preservar perfis, filas e operações pendentes antes de voltar à versão anterior. [Procedimento herdado](../p64-38/ROLLBACK.md)

Produção, banco real, zona DNS, e-mail, backups existentes e branch principal foram preservados. O parecer permanece C e a implantação aguarda autorização posterior à homologação.
