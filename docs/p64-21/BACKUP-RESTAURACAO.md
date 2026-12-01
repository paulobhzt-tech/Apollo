# Backup e restauração

O checkpoint 00 preserva a base em Git Bundle. A recuperação em outro clone conferiu o SHA e executou `git fsck --full`. A bateria de backend exercitou restauração em namespaces descartáveis.

O destino externo independente está pendente. O timer e o procedimento de restauração existentes são pontos de partida. A aceitação exige evidência de execução a cada 15 minutos, criptografia, SHA-256, retenção, teste de atraso e restauração com dados fictícios.

[Timer](../../deploy/vps/apollo-cloud-backup.timer) · [Restauração descartável](../../deploy/vps/restore-cloud-drill.sh) · [Rollback](ROLLBACK.md)
