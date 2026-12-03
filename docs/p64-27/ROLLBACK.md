# Rollback experimental

O checkpoint da base recuperou a árvore original em outro checkout. Use o SHA inicial documentado em [Checkpoints](CHECKPOINTS.md) como referência de rollback. A CI de pacote foi configurada para ensaiar a troca de imagem e a restauração em banco fictício. Para homologar, valide os hashes do pacote, confira projeto, rede, contêiner e volume exclusivos, restaure no laboratório e compare as contagens e os totais antes de aceitar o resultado. Veja o [procedimento da base](../p64-32/ROLLBACK.md).

Nesta rodada, o bundle do checkpoint P64.26 foi restaurado em checkout independente. O SHA e o status limpo coincidiram com o checkpoint. O [workflow de pacote e rollback](https://github.com/paulobhzt-tech/Apollo/actions/runs/47142214741) passou para o build `3a00c95321fa29be1d9d5d3f94a2547bc0908548`, em laboratório. A nova configuração de CI usa a base imediatamente anterior a esta rodada para a revisão funcional subsequente.
