# Backup e restauração

A bateria do backend executou a restauração descartável com dados fictícios. A cópia externa histórica e a periodicidade de 15 minutos na VPS aguardam acesso autorizado ao laboratório e aos logs de backup. A restauração de campo deve comparar coleções, registros, totais financeiros, integridade, alertas e tempo de recuperação.

A migração OAuth própria segue adiada. A revogação das credenciais experimentais expostas e a descontinuação anunciada do Client ID compartilhado do Rclone seguem como pendências de continuidade. Consulte o [procedimento operacional](../p64-32/BACKUP-OPERACIONAL.md).


## Restauração local do banco de carga

O arquivo de laboratório passou em `gzip -t` e na verificação SHA-256. A primeira tentativa atingiu o limite de arquivos abertos da réplica descartável. O reteste usou MongoDB 7.0.37 no loopback, com limite suficiente e um namespace vazio. A restauração confirmou 614 documentos, 38 coleções e 96 índices em 1,010 s. Foram comparados os totais da carga e duas restaurações independentes do mesmo arquivo. As 25 vendas somaram R$ 250,00, com estoque 75 e diferença de caixa de R$ 0,00. [Comparação da restauração](evidencias/restauracao-mongo.json)

Após reiniciar a réplica local, a conferência repetiu a quantidade de vendas, o total, o estoque e a diferença de caixa. [Resultado do reinício](evidencias/reinicio-mongo.json)

## Restauração local desta rodada

Com o build `3a00c95321fa29be1d9d5d3f94a2547bc0908548`, o MongoDB fictício gerou um archive gzip. SHA-256 `8601da0c82ff9c8c62c5d5160468377df3611d3ccc65f892985fa7106baf70ff`. Checksum, compactação e leitura do formato foram verificados. O primeiro restore ficou sem espaço, e o novo ensaio em contêiner separado com rede `none` restaurou 52 documentos, sem falhas, em 38 coleções. O comando MongoDB `validate` passou nas 38 coleções.

O [ensaio SFTP na CI](https://github.com/paulobhzt-tech/Apollo/actions/runs/47142214562) passou com dados fictícios. A recuperação via Google Drive e Windows desta candidata depende de acesso ao ambiente experimental. A evidência P64.24 fornecida pelo proprietário continua vinculada ao seu SHA e ao seu arquivo.
