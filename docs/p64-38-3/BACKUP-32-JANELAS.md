# Backup 32 janelas

**0/32 restaurações externas aceitas.** O smoke oficial conferido registra uma restauração por SFTP local, uma janela e diferença de R$ 0,00. O executor atual não apresenta remoto rclone nem identidade age autorizada. O modo periódico externo ficou sem iniciar.

No executor capaz, configurar remoto, prefixo exclusivo e identidade via custódia protegida, seguindo o [procedimento versionado](../p64-38-2/PARECER.md). Exigir `periodic_passed`, 28.800 segundos monotônicos, 32 capturas únicas em janelas de 15 minutos, 32 releituras com hash, 32 restaurações com comparação integral e diferença zero, além da rejeição dos arquivos fora da janela e corrompidos.

A revisão do script confirmou que a rejeição explícita de janela anterior roda em `--periodic-smoke`. Para o aceite, anexar também essa evidência e uma prova de corrupção controlada em origem ou prefixo descartável do ensaio. O marcador `periodic_passed` também pode ser emitido com SFTP local. Exigir a origem da transferência registrada como `external` e reconciliar os objetos relidos com os manifestos antes do aceite.
