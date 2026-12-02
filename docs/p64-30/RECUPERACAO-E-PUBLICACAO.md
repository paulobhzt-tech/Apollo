# Recuperação e publicação experimental

CP00 e CP02 apontam para `9f985ba3a5f386d7ec278b5918883fa61de7fe4a`. A P64.29 contém oito commits após a P64.28. O manifesto original confirmou os dois bundles, o pacote-fonte e as três capturas da galeria. Um repositório vazio recebeu os dois bundles e fez checkout do SHA inteiro com 24 documentos em `docs/p64-29`.

CP01 foi confirmado por `git ls-remote` após push na branch experimental P64.29. A principal continuou em `b94730282029248b7e1e6153f30381621dfebb51`. A auditoria do diff conferiu arquivos, padrões de segredo e workflows alcançados pelo push. Os workflows alcançados da P64.29 fazem validação de CI. A API de webhooks retornou HTTP 403 para a integração.

Para recuperar a P64.29 em um novo computador

```bash
git clone --branch feat/p64-29-reconstrucao-visual-consolidacao-operacional https://github.com/paulobhzt-tech/Apollo.git
cd Apollo
test "$(git rev-parse HEAD)" = 9f985ba3a5f386d7ec278b5918883fa61de7fe4a
test "$(git rev-list --count 54cacb534bb9afa3179af756fd9d57a12d4c169c..HEAD)" = 8
git merge-base --is-ancestor 54cacb534bb9afa3179af756fd9d57a12d4c169c HEAD
```

Para recuperar sem rede, confira `sha256sum -c` no diretório dos arquivos. Em repositório vazio, faça fetch de `refs/tags/CP00-p64-29` a partir do bundle base e de `HEAD` a partir de `P6429-alteracoes.bundle`. Faça checkout de `FETCH_HEAD` e confira o SHA acima. A P64.30 gera um bundle autossuficiente no job de pacote Docker.
