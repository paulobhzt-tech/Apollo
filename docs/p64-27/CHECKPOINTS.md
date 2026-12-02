# Checkpoints P64.27

O CP00 foi criado no SHA publicado da P64.26, `1cb9ee605f69d38e0105a272b35ef939994303a0`. O SHA anteriormente testado é `3162be2b7cd3994b12060c47659283e1efe97daa`. Entre eles existem três commits que afetam documentação, evidências e o workflow de carga. O diff de backend, frontend, desktop, testes e ferramentas está vazio.

A restauração do CP00 foi ensaiada em clone independente. A verificação SHA-256, o SHA de HEAD e `git fsck --full` passaram. SHA-256 do bundle `e8d961ba601c9168709a0c43ff1993fcb4e29f0900d9ced21c4861e3673c4896`.

Para reproduzir, crie uma referência local para o SHA do CP00, rode `git bundle create Apollo-CP00.bundle checkpoint/p64-27-cp00`, gere um manifesto com `sha256sum` e restaure com `git clone -b checkpoint/p64-27-cp00 Apollo-CP00.bundle Apollo-restaurado`. Confira o manifesto, a integridade do Git e o SHA restaurado antes de usá-lo.
