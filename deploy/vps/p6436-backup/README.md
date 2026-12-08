# Backup independente de p6436-mongo

O serviço histórico continua copiando `apollo-p64-21-mongo`. As unidades desta pasta são exclusivas de `p6436-mongo` e da base `grepapollo_p6436_lab`. O script confere o ID do contêiner resolvido pelo Compose e usa esse mesmo ID para o dump. A cópia exige uma réplica primária com apenas a base esperada entre os bancos de aplicação.

## Instalação na HostGator

1. Consulte os rótulos Compose do contêiner em execução. Use o projeto e a configuração reais. Confira o contêiner resolvido por `docker compose -f CAMINHO -p PROJETO ps -q mongo` contra `docker inspect --type container --format '{{.Id}}' p6436-mongo`.
2. Tenha `age`, `rclone`, Docker Compose e Python no host. Confirme a chave pública age com o custodiante. Mantenha a chave privada fora da VPS e do destino.
3. Instale os scripts `backup-cloud.sh`, `backup-cloud-state.py` e `backup-p6436.sh` em `/opt/apollo-p6436-backup/`. Instale as duas unidades com seus nomes originais em `/etc/systemd/system/`. Copie o exemplo para `/etc/apollo/p6436-backup/backup.env`, modo 0600, e preencha a configuração real.
4. Verifique as unidades, recarregue o systemd e rode `systemctl start apollo-p6436-backup.service`. Confirme uma entrada `verified` em `/var/lib/apollo/p6436-backup/status/status.json` e o par remoto `.age` e `.sha256`. O manifesto só é enviado após releitura remota e comparação do SHA-256.
5. Em um host de recuperação, valide o par e execute `restore-cloud-drill.sh` com a chave privada custodiada, a configuração rclone e os parâmetros da instância correta. Compare contagens, totais, recibos, chaves de índices e unicidade com o registro da origem. Use Docker com rede isolada e confirme o hash antes da restauração.
6. Habilite o timer da nova unidade apenas após o primeiro ciclo e a restauração verificados. Valide as execuções seguintes e monte os metadados da nova rotina no contêiner de laboratório, somente para leitura. Configure `APOLLO_CLOUD_BACKUP_STATUS_FILE` com o caminho interno montado e verifique o estado na interface.

A exclusão automática está desabilitada. Para rollback, desabilite somente `apollo-p6436-backup.timer`, aguarde o término do serviço em andamento e preserve as cópias e manifestos.
