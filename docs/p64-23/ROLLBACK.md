# Recuperação Git

A base `bbc7c16f3c88c1f200577526359625bc2d6bf3ea` foi conferida no remoto e preservada na tag `p64-23-interface-aprovada-checkpoint`. A principal estava em `b94730282029248b7e1e6153f30381621dfebb51`.

O bundle preserva o histórico alcançável, a branch inicial e a tag. A verificação e a restauração em clone independente passaram, com `git fsck --full` e conferência dos SHAs. SHA-256 `abb6f8457967dc111fd97bbd33e429988356e41282d269048c7b84002c21c4ec`.

```sh
git bundle verify Apollo-p64-23-checkpoint.bundle
git clone --branch feat/p64-23-interface-aprovada-implementacao-definitiva Apollo-p64-23-checkpoint.bundle Apollo-restaurado
git -C Apollo-restaurado fsck --full
git -C Apollo-restaurado rev-parse HEAD p64-23-interface-aprovada-checkpoint
```

Os dois SHAs esperados são o SHA da base. Para rollback de uma instalação experimental, selecionar o pacote anterior no laboratório e validar o manifesto de build e o banco fictício restaurado antes de reabrir a porta experimental. [Bundle](evidencias/Apollo-p64-23-checkpoint.bundle)
