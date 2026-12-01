# Rollback P64.19

Para recuperar código em outro checkout, acesse a cópia privada do C0 e execute:

```bash
sha256sum -c SHA256SUMS
git bundle verify c0.bundle
git clone c0.bundle apollo-recuperacao
git -C apollo-recuperacao switch --detach backup/apollo-p64.19-c0
git -C apollo-recuperacao rev-parse HEAD
```

O SHA esperado é `a99b3f7412458da012dcb9a46d6f205022b3ab33`. O C0 também recuperou um registro fictício com 4.500 centavos e 99 unidades em banco distinto. O rollback da aplicação segue `deploy/vps/test-p63-rollback.sh`, com a P64.18 compilada em `06a44b2` como imagem anterior. Confira os manifestos, o arquivo de restauração e os resultados do ensaio empacotado. Windows físico, Apache na VPS e destino externo exigem verificação própria. [Pacote de laboratório](https://github.com/paulobhzt-tech/Apollo/actions/runs/46650747018)
