# Matriz de aceite P64.19

| Requisito da P64.18 ou da P64.19 | Estado | Evidência ou dependência |
| --- | --- | --- |
| SHAs da P64.18 e duas linhas da P64.17 | APROVADO COM EVIDÊNCIA | Ancestralidade conferida no clone, incluindo `06a44b2`, `e77f38d`, `1cef1dc` e `a99b3f7`. |
| SHA servido na VPS e diagnóstico do 403 histórico | BLOQUEADO COM MOTIVO ESPECÍFICO | HTTPS responde 401 sem credencial. Apuração depende de acesso experimental autorizado. |
| C0 do código | APROVADO COM EVIDÊNCIA | Bundle verificado, SHA-256 confirmado e tag restaurada em clone independente. |
| C0 do banco fictício | APROVADO COM EVIDÊNCIA | Dump restaurado em banco distinto, contagem, saldo e estoque conferidos. |
| Preservação local da imagem e pacotes históricos | BLOQUEADO COM MOTIVO ESPECÍFICO | O armazenamento do ZIP histórico respondeu 403 no download. Confirmação da listagem e recuperação em CI disponíveis. |
| Vias, larguras e bloqueio após cancelamento total | APROVADO COM EVIDÊNCIA | Build Web, testes Node e testes de integração com banco descartável. Aceite físico em linha própria. |
| Conferência em papel após aceite do spooler | APROVADO COM EVIDÊNCIA | Teste de API em MongoDB verifica conferência, liberação, reenvio da confirmação e bloqueio de nova via. |
| Durabilidade do Print Bridge em falhas reais | PENDENTE | Reinícios físicos, corte, falta de papel, energia e resultado individual por via. |
| KDS e cancelamentos parciais por setor | PENDENTE | Falta validação ponta a ponta e dos avisos. |
| Revisão de campos numéricos | PENDENTE | Quantidade na divisão e limites de Smart Sync preservados do commit anterior. |
| Interface Consumer, mesas, balcão e temas | PENDENTE | Comparação automatizada tem escopo definido. As 76 referências foram recebidas e inventariadas. Revisão funcional integral em aberto. |
| Pagamentos parciais e concorrência | APROVADO COM EVIDÊNCIA | Job de integração com MongoDB e transações. |
| Pagamentos mistos, caixa, estoque e relatórios | PENDENTE | Conciliação integral de turno, fiado, estoque, compras, produção e relatórios em aberto. |
| Smart Sync, abertura offline e Garçom Mobile | PENDENTE | Cobertura automatizada parcial. Recuperação da fila em dispositivos e homologação de permissões pendentes. |
| Apollo Access | PENDENTE | CI de acesso administrativo disponível. Roteiro de perfis, horários, revogação e renovação ponta a ponta em aberto. |
| Backup e restauração externos em SFTP descartável | APROVADO COM EVIDÊNCIA | Job de laboratório desta revisão. |
| Backup externo operacional a cada 15 minutos | BLOQUEADO COM MOTIVO ESPECÍFICO | Destino externo experimental autorizado indisponível. |
| Auditoria criptográfica, Apollo IA e painel gerencial | PENDENTE | Testes parciais do histórico. Aceite ponta a ponta em aberto. |
| Web/PWA e manifesto da candidata | APROVADO COM EVIDÊNCIA | Build e verificação local dos 37 arquivos, artefato Web/PWA no GitHub. |
| Navegadores e dispositivos | PENDENTE | Aceite completo inclui Chrome, Edge e Safari físico. |
| Empacotamento e rollback integrado Docker | APROVADO COM EVIDÊNCIA | CI compilou a candidata e a imagem de referência, verificou o manifesto e restaurou banco fictício. |
| Instalador Windows em runner | APROVADO COM EVIDÊNCIA | Build e instalação limpa no Windows Server 2022. |
| Empacotamento portátil e Windows Print Agent | APROVADO COM EVIDÊNCIA | Pacotes e testes de laboratório no GitHub Actions. |
| Windows 11, Epson, Android e iPhone físicos | BLOQUEADO COM MOTIVO ESPECÍFICO | Equipamentos e sessão de homologação experimental indisponíveis ao executor. |
| Testes contínuos de oito horas | PENDENTE | Execução de laboratório sem resultado final na data deste relatório. |
| Implantação HostGator e rollback na VPS | BLOQUEADO COM MOTIVO ESPECÍFICO | Acesso administrativo e isolamento experimental por confirmar. |
| C9 e liberação operacional | PENDENTE | Depende de fechar os requisitos críticos e apresentar as evidências ao proprietário. |

[Checkpoints](CHECKPOINTS.md) · [Relatório e artefatos](P64.19-RELATORIO-FINAL.md)
