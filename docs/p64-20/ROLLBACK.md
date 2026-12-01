# Recuperação C0

Em local privado, junto ao bundle e ao dump fictício:

```sh
sha256sum -c SHA256SUMS
git bundle verify c0.bundle
git clone c0.bundle apollo-recuperacao
git -C apollo-recuperacao switch --detach backup/apollo-p64.20-c0
git -C apollo-recuperacao rev-parse HEAD
```

SHA esperado `c7b7afa19519cf68bab72fb0a27f353f45f46da2`. O dump foi restaurado com `mongorestore --archive --gzip` e remapeamento dos namespaces de `apollo_restore_test_p6419_c0.*` para `apollo_restore_test_p6420_c0.*`. Os hashes podem ser conferidos no registro C0. [Registro C0](evidencias/SHA256SUMS-C0.txt)
