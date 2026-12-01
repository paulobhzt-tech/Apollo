# Backup externo

O mecanismo existente usa timer de 15 minutos, compressão, criptografia age, upload rclone e revalidação SHA-256 do remoto. A CI executa backup e restauração com servidor SFTP descartável. O ensaio restaurou cinco coleções. O RPO e o RTO observados nessa fixture foram de 2 segundos cada. O aceite do destino externo da Espeteria depende de remoto autorizado com prefixo experimental próprio.

Em host dedicado, use banco, projeto Compose, diretórios e credenciais exclusivos de homologação. Preencha as variáveis do manual com esse escopo, execute o backup manual, restaure em contêiner descartável e compare dados conhecidos. Só então habilite o timer e acompanhe os ciclos. O RPO operacional permanece pendente. [Configuração e comandos](../../deploy/vps/README.md) · [CI](https://github.com/paulobhzt-tech/Apollo/actions/runs/46650746954)
