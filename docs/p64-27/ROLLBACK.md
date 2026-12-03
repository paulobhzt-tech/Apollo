# Rollback experimental

O checkpoint da base recuperou a árvore original em outro checkout. Use o SHA inicial documentado em [Checkpoints](CHECKPOINTS.md) como referência de rollback. A CI de pacote foi configurada para ensaiar a troca de imagem e a restauração em banco fictício. Para homologar, valide os hashes do pacote, confira projeto, rede, contêiner e volume exclusivos, restaure no laboratório e compare as contagens e os totais antes de aceitar o resultado. Veja o [procedimento da base](../p64-32/ROLLBACK.md).
