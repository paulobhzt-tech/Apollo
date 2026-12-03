# Migração OAuth do Rclone

**OAuth pessoal pendente por dependência externa — backup atual preservado.** Estado informado pelo proprietário em 03/12/2026. A migração aguarda o retorno do Google sobre a cota de projetos. O proprietário informou que `gdrive` e `apollo-criptografado` funcionavam na última verificação e que `gdrive-novo` retornava `invalid_client`.

1. Guarde cópia privada e restrita da configuração atual. Verifique o SHA-256 da cópia local e preserve as duas senhas do remote crypt. Mantenha o timer e os remotes ativos durante todo o ensaio.
2. Configure o cliente OAuth pessoal em uma cópia independente do arquivo de configuração. Crie um remote Drive de laboratório e um alias crypt independente com as mesmas senhas e parâmetros do crypt vigente. Use os comandos com `--config` apontando explicitamente para essa cópia.
3. Execute listagem em modo somente leitura, depois grave um arquivo de teste em um prefixo experimental exclusivo. Baixe-o pelo alias crypt e confira o SHA-256 com o arquivo de origem. Use o alias para baixar também um backup antigo autorizado e seu checksum.
4. Confira SHA-256 e gzip e rode [a restauração isolada](../../deploy/vps/restore-drill.sh) para validar contagens e coleções. O [registro de restauração](BACKUP-RESTAURACAO.md) deve indicar data, arquivo, hash e ambiente.
5. Com autorização, valide a configuração de serviço em paralelo e faça a troca controlada. Verifique o primeiro backup no destino, recupere-o e restaure-o em laboratório. Se houver falha, restaure a configuração e a unidade anteriores a partir do checkpoint, mantenha os dois remotes e confirme novo backup com o remote original.

## Verificação automatizada

Execute com remotes previamente configurados no arquivo independente. O remote de escrita e o de leitura devem usar o alias crypt de laboratório. O prefixo fornecido deve ser exclusivo do ensaio.

```bash
bash tools/p6427-verify-rclone-migration.sh /caminho/privado/rclone-lab.conf \
  crypt-lab: apollo-oauth-lab-validacao crypt-lab:homologacao-p6424/backups \
  apollo-experimental-20261203-143000.archive.gz
```

O [verificador](../../tools/p6427-verify-rclone-migration.sh) foi executado com Rclone crypt local e o archive descartável de 52 documentos. A leitura, gravação imutável da sonda, leitura descriptografada, verificação do SHA-256 e verificação do gzip passaram. A cópia local verificada fica disponível para a restauração independente. O Google Drive permanece pendente nesta rodada.
