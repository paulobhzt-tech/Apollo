# Backup SFTP independente

Use o modelo somente com um host independente autorizado, armazenamento separado e conta limitada ao prefixo exclusivo. O destino existente permanece em seu serviço e agendamento atuais.

1. Gere uma chave SSH dedicada no host experimental e restrinja a chave pública à conta SFTP. Obtenha a chave de host do administrador por canal independente e compare a impressão digital antes de criar o known_hosts. Proteja chave privada, known_hosts, configuração e ambiente. Use uma chave age nova e mantenha a identidade de recuperação separada do host de origem e do destino.
2. Preencha cópias dos modelos. Execute uma listagem limitada com essa configuração, depois envie e restaure conteúdo fictício no prefixo novo. Compare SHA-256. O script existente cifra o dump com age, relê o objeto remoto e publica o manifesto somente após verificar o hash do ciphertext.
3. Confirme a origem experimental, a configuração e os nomes das unidades. Valide as unidades no host e execute uma vez. Depois de validar o primeiro backup, habilite o timer de 15 minutos. O timer fica em namespace independente do serviço Drive.
4. Integre o journal da unidade e o alerta daemon.err ao monitor existente. Leia a última entrada verified de status/status.json. Considere atrasado após 30 minutos sem cópia verificada. Um estado failed deve gerar alerta imediato, e uma execução perdida deve aparecer no monitor de atraso. O logger registra o evento localmente. A entrega a um canal externo depende da integração de monitoramento.
5. Para restauração, baixe o par .archive.gz.age e .sha256 para diretório segregado, confira sha256sum -c, decifre com a identidade de recuperação e valide gzip. Restaure somente em MongoDB novo, com rede isolada e nome de banco exclusivo, usando o procedimento de ensaio existente. Confira pedidos, pagamentos, estoque, recibos e reconciliação. Registre o intervalo até a última cópia útil e o tempo até recuperar a aplicação.
6. Retenção fica em modo somente acréscimo no ensaio. Para aprovar expiração, teste as regras de prune-cloud-backups.py com fixtures e valide a capacidade do destino, dias de retenção, mínimo de pares completos e restauração recente. Habilite prune somente no prefixo novo com autorização de retenção. Nenhuma regra deste perfil aponta para o Google Drive.

O teste de loopback validou SFTP autenticado e recuperou o mesmo SHA-256. O destino externo, a entrega de alerta, a agenda e a política efetiva de retenção aguardam homologação em infraestrutura autorizada.

Para monitorar sem consultas SFTP, execute check-status.py apontando para o status.json do serviço independente. Código zero indica cópia em dia. Conecte código diferente de zero ao alerta existente.
