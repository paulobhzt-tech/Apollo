# Checkpoints P64.27

## Checkpoint desta execução

| Referência | SHA |
| --- | --- |
| Build anterior informado | `3162be2b7cd3994b12060c47659283e1efe97daa` |
| P64.26 informada | `1cb9ee605f69d38e0105a272b35ef939994303a0` |
| Base inicial efetiva P64.33 | `647a546bfdc0dd752e15c3eba69aee39c55d1df0` |
| Revisão funcional compilada e testada localmente | `49af9b0a676ee9db90f6f0f03bbb64b82f4d4a98` |

O bundle inicial foi verificado e clonado em um diretório novo com checkout explícito da branch. `git fsck --full`, SHA do commit e SHA da árvore coincidiram. SHA-256 do bundle inicial `2f86af93cbf319db345b774f836e7c8b6e02f925b4120c218a29708594c43837`. A ponta publicada inclui também a documentação e a configuração de CI.

## Checkpoint da execução anterior

O CP00 foi criado no SHA publicado da P64.26, `1cb9ee605f69d38e0105a272b35ef939994303a0`. O SHA anteriormente testado é `3162be2b7cd3994b12060c47659283e1efe97daa`. Entre eles existem três commits que afetam documentação, evidências e o workflow de carga. O diff de backend, frontend, desktop, testes e ferramentas está vazio.

A restauração do CP00 foi ensaiada em clone independente. A verificação SHA-256, o SHA de HEAD e `git fsck --full` passaram. SHA-256 do bundle `e8d961ba601c9168709a0c43ff1993fcb4e29f0900d9ced21c4861e3673c4896`.

Para reproduzir, crie uma referência local para o SHA do CP00, rode `git bundle create Apollo-CP00.bundle checkpoint/p64-27-cp00`, gere um manifesto com `sha256sum` e restaure com `git clone -b checkpoint/p64-27-cp00 Apollo-CP00.bundle Apollo-restaurado`. Confira o manifesto, a integridade do Git e o SHA restaurado antes de usá-lo.

A segunda revisão funcional, `cb123f534c67cee361aa63adf759692097f49682`, tem build e manifesto próprios. O [pacote Docker](https://github.com/paulobhzt-tech/Apollo/actions/runs/47050339511/artifacts/15693390122) inclui o bundle da revisão, restaurado na CI, e a imagem de rollback fixada na P64.33. O commit posterior de documentação registra as evidências dos SHAs de execução.

O bundle da revisão de login `796e6745d57135f51b6c3125d6f7450f41ebd613` foi recriado, restaurado em repositório independente e conferido por `git fsck --full` e pelo SHA da árvore. SHA-256 `2d17afe4ee20b90274060ef67b67f736a3aaec2d8fade73804f5fc7c90a8eb3b`.

## Branch de consolidação desta rodada

O checkout inicial estava limpo em `1cb9ee605f69d38e0105a272b35ef939994303a0`. A tag local `p64-27-consolidacao-definitiva-checkpoint-00` marca esse commit. O bundle incluiu as refs coletadas e foi verificado e restaurado em diretório independente. O SHA-256 foi `db031239402e13626cb51493b1975d4ef3d7c97f893252856a24f3df572cb587`. A restauração confirmou HEAD, árvore de trabalho limpa e integridade do Git.

A branch local avançou por fast-forward até `ed8bdb30332850e3bca9ab1e03093c63a8a41ff2`, seis commits à frente da P64.33 e já contendo a primeira branch P64.27 e as P64.28 a P64.33. A tag local `p64-27-consolidacao-definitiva-checkpoint-01` marca essa base antes das edições.

O checkpoint local `p64-27-consolidacao-definitiva-checkpoint-02` marca a revisão de CI `fd07d18cf3a19068adcf1ca54634fe6e15bd0a97`. O [pacote dessa revisão](https://github.com/paulobhzt-tech/Apollo/actions/runs/47142794901/artifacts/15744713554) inclui imagem experimental, imagem de rollback, bundle restaurado pelo workflow, manifesto e hashes.

[Refs e SHAs coletados](evidencias/consolidacao/refs-iniciais.txt) · [Status inicial](evidencias/consolidacao/status-inicial.txt)
