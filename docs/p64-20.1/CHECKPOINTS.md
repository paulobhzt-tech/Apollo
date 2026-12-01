# Checkpoints da P64.20.1

| Checkpoint | Estado | Evidência |
| --- | --- | --- |
| C0 | APROVADO COM EVIDÊNCIA | Bundle da base verificado e restaurado em checkout independente. Pacote Web anterior preservado. Dump fictício restaurado com 1 registro, saldo de 4.500 centavos e estoque 99 conferidos. Os cenários novos usaram bancos descartáveis distintos no laboratório. |
| C1 | PENDENTE | Navegação, acesso, mesas, balcão, pré-conta, revisão, caixa, produtos, histórico, painel, configuração, Access, impressão, Sync e KDS receberam alterações. A matriz identifica lacunas de cada estado. |
| C2 | PENDENTE | Galeria parcial e pacote para avaliação disponibilizados. Aceite visual integral segue pendente. |
| C3 a C8 | PENDENTE | Precisão decimal, reconciliação, backup externo e aceite operacional seguem o gate visual. |
| C9 | PENDENTE | A P64.19 continuou em exercício durante esta rodada. O cenário final da P64.20.1 ainda não foi iniciado. |
| C10 | BLOQUEADO COM MOTIVO ESPECÍFICO | Equipamentos físicos e acesso experimental autorizado à HostGator indisponíveis nesta sessão. |
| C11 | PENDENTE | Recuperação Git do C0 exercitada. Rollback integrado desta candidata em aberto. |

O bundle ficou no laboratório. Para conferir uma cópia privada:

```sh
sha256sum -c SHA256SUMS
git bundle verify c0.bundle
git clone c0.bundle apollo-recuperacao
git -C apollo-recuperacao rev-parse HEAD
```

O SHA esperado é `bf74f921ea2012d8078b2dc0babb07eabd0d22d5`. [SHA-256 do C0](evidencias/SHA256SUMS-C0.txt)
