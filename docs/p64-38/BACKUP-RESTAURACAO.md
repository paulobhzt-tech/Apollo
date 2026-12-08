# Backup e restauração

O host mostrou `gdrive`, `apollo-criptografado` e `gdrive-novo`. O serviço experimental ativo a cada 15 minutos registrou sucesso em 07/12/2026, às 23h02min48s, mas seu script aponta para `apollo-p64-21-mongo` com destino `apollo-criptografado:homologacao-p6424/backups`. O banco ativo está em `p6436-mongo`. A API atual também não recebeu `APOLLO_CLOUD_BACKUP_STATUS_FILE`. Portanto o agendamento histórico não é evidência de cobertura do banco instalado.

No executor Cloud, a cópia fictícia passou por SFTP autenticado e criptografia age, releitura e SHA-256. O restore em Mongo isolado recuperou cinco documentos em cinco coleções e verificou os recibos de sincronização. RTO medido de 3 s e RPO de 1 s no cenário fictício. Chave de host divergente e corrupção foram rejeitadas. A retenção foi testada apenas no diretório fictício. As primeiras tentativas esgotaram espaço no Docker. O resultado aprovado usou tmpfs de 768 MiB para o Mongo descartável.

A ativação de um novo serviço exige origem comprovada, destino exclusivo, instalação de age no host ou infraestrutura equivalente aprovada, chave de recuperação segregada e montagem dos metadados no contêiner da API. O serviço e os arquivos históricos ficam preservados. [Procedimento existente](../../deploy/vps/README.md)
