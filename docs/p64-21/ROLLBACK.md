# Rollback

O checkpoint de código é `p64-21-checkpoint-00` em `23638793c5eb33928b2f4671c4d486748c2bac13`. Confira o hash, execute `git bundle verify`, clone em outro diretório e valide o tag e o histórico.

O workflow Docker prepara as imagens candidata e anterior pelo SHA, executa a troca em rede local isolada e usa dump com dados fictícios na restauração. Consulte a execução do SHA correspondente antes de considerar o ensaio concluído. A reversão na VPS depende de homologação isolada no host autorizado.

[Ensaio Docker](../../deploy/vps/test-p63-rollback.sh) · [Workflow dos artefatos](../../.github/workflows/p63-pacote-docker-isolado.yml)
