# VPS de homologação

O laboratório local usou MongoDB 7 em réplica descartável, porta 27127 publicada exclusivamente em loopback, e API HTTPS na porta 18651. O ambiente local observou falta de espaço durante a montagem dessa réplica. O teste recuperou espaço após remover caches e o contêiner descartável inicial.

O acesso à VPS HostGator está pendente. Siga o [diagnóstico da base](../p64-32/VPS-HOMOLOGACAO.md) para aferir RAM, swap, disco, portas, redes, volumes, Apache e capacidade antes de dimensionar qualquer candidata.
