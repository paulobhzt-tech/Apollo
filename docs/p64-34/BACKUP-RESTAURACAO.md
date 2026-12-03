# Backup e restauração

O [laboratório de transferência externa e restauração fictícia em CI](https://github.com/paulobhzt-tech/Apollo/actions/runs/47151237400) passou em ambiente descartável. A P64.34 aguarda um destino externo autorizado com operação periódica de 15 minutos e recuperação de uma cópia da candidata. O RPO do Google Drive continua sem medição nesta rodada e os backups anteriores permanecem preservados.

A cópia local da candidata foi restaurada em uma segunda instância MongoDB com diretório separado e conexão restrita a loopback. Foram restaurados 99 documentos em 38 coleções, sem falhas. O conteúdo de cada documento e a validação estrutural coincidiram. O checksum e o gzip também passaram. O tempo local efetivamente medido está no [resultado](evidencias/mongo-restauracao.json). A cópia restaurada é de laboratório, com dados fictícios.
