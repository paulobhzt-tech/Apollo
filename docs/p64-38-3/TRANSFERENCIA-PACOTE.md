# Transferencia pacote

ZIPs oficiais materializados em `/workspace/work/artifacts`. `unzip -tq` passou nas cinco cópias oficiais. Hashes SHA-256 coincidem com os metadados do GitHub Actions.

| Artefato | SHA-256 |
|---|---|
| Docker 16324629638, 402.917.461 bytes | `43e8a250b482e396b1572a3572aeb8b4521d011fd8e5ccdfb0d4a2f6a311e991` |
| Backup smoke 16324982027 | `1e93b7d059c500dccf3f1097850b4389e939138f86fe3776d7b0f3637eb4144b` |
| Instalador 16325968992 | `0347f95b7cf2a7e99984467233258e5277e7a883775cda7c8e766c0622f875cc` |
| Evidências de impressão 16326590196, candidata 61d7555 | `69324dff6a0d031f43c68ec73e4d679ff17ccee2fa975aa3294beaf3bfa32ee6` |
| Evidências de impressão 16326168835, commit e0687a6 | `fdb26a085cb28e10ac8f422c62922ed69a7a9d710e3c629f172ff0e6da0ebf00` |

Os manifestos internos de candidata, PWA e rollback passaram. `docker load` confirmou o ID `sha256:8e46ebb3f7d7904e26af0d0543b2b0a9723aeecaa049311d70a8718015f99c0b`. Trata-se do ID local da configuração da imagem. O arquivo carregado não trouxe RepoDigest. O ZIP de evidências com sufixo `61d7555…` contém manifesto e resultado do ciclo com o SHA candidato. O executável desse ciclo consta no manifesto com hash distinto do instalador experimental disponibilizado em `e0687a6…`. O workflow da candidata publicou as evidências, e o executável experimental validado veio do workflow posterior. A transferência à HostGator depende de restabelecer acesso autenticado.

Os três registros do ZIP de evidências de impressão são idênticos aos registros correspondentes do ZIP do instalador. Os manifestos do ensaio empacotado identificam a candidata e seu reinício por `61d755520fcd09e9ce177616f92e848ccd0dc0fd`, e o estado anterior e rollback por `d058093b9ae819c3acb1f09b103d64d96d6614a5`. O ID de configuração registrado no tarball de rollback é `sha256:925b4062fbeb5fbef5c29789b112af6e9b5ee9f106ce667e16d239b7813d7199`.

Os 103 hashes do manifesto Web/PWA foram recalculados diretamente sobre as entradas do ZIP e conferiram.
