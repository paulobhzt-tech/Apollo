# Correções implementadas

- `dc58b9a`. Central de Impressão distingue erro da API, ausência de heartbeat recente, envio do dispositivo e conferência no papel. Mostra o último contato registrado, sinaliza falhas na consulta da fila e usa apenas respostas bem-sucedidas para iniciar processamento automático local. O catálogo usa a largura disponível, dá mais espaço aos nomes e limita a descrição a uma linha nos cartões, com descrição completa na lista.
- `4250e4e`. A Central de Backup e o aviso administrativo consultam o mesmo estado do backup externo. Uma execução em andamento só afasta o aviso quando há uma cópia verificada nos últimos 30 minutos. O aviso anterior continua disponível onde o backup externo ainda não está integrado.
- `c1fee45`. Teste de navegador cobre cópia recente, execução com cópia vencida e ausência de integração do servidor.
